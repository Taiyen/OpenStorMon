"""An answer the model gave up on for a reason of its own (no tool refused it) says what this turn listed and which
measures the sentence asks were not read, never 'I could not put the answer together' and never the model's note; a
refusal of XorMon that still stands keeps its own words (the .40 turns of 8. 10.)."""

from __future__ import annotations

import pytest

from pyxbotagent.agent.runner import held_names, turn_names
from pyxbotagent.compose import ComposeEnv, compose_answer, model_ended_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.tools.identity import asked_scope
from pyxbotagent.testing import tool_ctx
from tests.xbot_aggregate.test_aggregate import ESXI_MEMORY, SCOPE, AggregateWorld, args
from pyxbotagent.tools.registry import call_tool

from .conftest import LAST_WEEK
from .test_metric_evidence_stands_on_the_concepts_of_the_sentence import SENTENCE, SIX, catalog, volumes  # noqa: F401
from .test_the_live_turns_after_host_load import lenovo  # noqa: F401

LISTED = "I listed 2 E-series Volumes on SIM - eseries and 2 Dell Compellent Volumes, but did not read"
GENERIC = "I could not put the answer together"
WHICH = ("Which volumes of SIM - eseries and Compellent had the highest write latency last week? Show read IOPS, "
         "write IOPS and both latencies.")


def gave_up(reason: str, note: str | None = None, result_refs: list[str] | None = None) -> list[dict]:
    return [{"kind": "unavailable", "result_refs": result_refs or [], "unavailable_reason": reason,
             **({"note": note} if note else {})}]


def text_of(parts) -> str:
    [part] = parts
    return part.claim["text"]


@pytest.mark.parametrize("reason", ["other", "missing_scope", "too_many_objects_for_table"])
def test_the_answer_says_what_was_listed_and_what_was_not_read(lenovo, reason):
    text = text_of(lenovo(gave_up(reason, "placeholder - will be replaced"), [])[2])
    assert text == (f"I could not answer this question: {LISTED} their read IOPS, write IOPS, read throughput, write "
                    "throughput, read latency and write latency."), text
    assert "placeholder" not in text and GENERIC not in text


def test_a_measure_this_turn_read_is_not_said_as_unread(lenovo):
    both = lenovo.table("union", ("IO Read", "IO Write"))
    assert f"{LISTED} their read throughput, write throughput, read latency and write latency." in text_of(
        lenovo(gave_up("other", result_refs=[both]), [])[2])
    # read of one platform only: what each lacks is said of it
    one = lenovo.table("eseries", ("IO Read", "IO Write"))
    assert (f"{LISTED} the read IOPS and write IOPS of the Dell Compellent Volumes." in text_of(lenovo(
        gave_up("other", result_refs=[one]), [], sentence="Read IOPS and write IOPS of the volumes of SIM - eseries "
                                                           "and Compellent last week")[2]))


def test_a_refusal_that_stands_keeps_its_words_and_one_put_right_does_not(lenovo):
    detail = {"status": 500}
    standing = SeenRefusal.of("read_metrics", "ng_error", "The public API answered 500.", detail=detail)
    put_right = SeenRefusal.of("read_metrics", "unknown_scope_value", "kind 'x' is not recorded",
                               words_put_right=True)
    kept = text_of(lenovo(gave_up("other"), [], refusals=[standing])[2])
    said = text_of(lenovo(gave_up("other"), [], refusals=[put_right])[2])
    assert ("ran into an error of its own" in kept, "I listed" in kept, LISTED in said) == (True, False, True), (
        kept, said)


def test_both_latencies_say_every_side_once(lenovo):
    # 'write latency' beside 'both latencies': the latency of every side, said once
    text = text_of(lenovo(gave_up("ambiguous_object"), [], sentence=WHICH)[2])
    assert f"{LISTED} their read IOPS, write IOPS and latency." in text, text
    text = text_of(lenovo(gave_up("other"), [], sentence="Show read IOPS and both latencies of the volumes of SIM - "
                                                         "eseries and Compellent last week")[2])
    assert f"{LISTED} their read IOPS and latency." in text, text


def test_a_sentence_naming_no_measure_says_what_was_listed(lenovo):
    text = text_of(lenovo(gave_up("other"), [], sentence="Show me all storage volumes of SIM - eseries and "
                                                         "Compellent")[2])
    assert ("this turn listed 2 E-series Volumes and 2 Dell Compellent Volumes and read none of their measures"
            in text), text


def test_a_sum_read_this_turn_is_a_read_of_its_measure(ctx, store, clock, catalog):
    world = AggregateWorld(memory_key=ESXI_MEMORY)
    tctx = tool_ctx(call=ctx, clock=clock, catalog=catalog)
    listed = call_tool("list_objects", tctx, store, world, {"scope": SCOPE})
    summed = call_tool("aggregate_objects", tctx, store, world, args(quantity="Memory total"))
    assert listed.ok and summed.ok, (listed.to_json(), summed.to_json())
    fresh = {listed.answer.refs_out.result_ref, summed.answer.refs_out.result_ref}
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog, fresh_results=fresh,
                     sentence="Total memory of the VMware ESXi hosts")
    text = text_of(compose_answer(gave_up("other"), env).parts)
    assert "this turn listed 3" in text and "did not read" not in text, text


def test_a_turn_the_model_ended_with_no_drafts_says_the_same(volumes, run, ctx, store, clock, catalog):
    # 3f29ab4f / a447213d: compose_answer with no claim twice, the turn ended invalid
    listed = [run("list_objects", {"scope": {"platform": platform, "kind": "volume"}}).refs_out.result_ref
              for platform in ("eseries", "compellent")]
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog,
                     fresh_results=set(listed), sentence=SENTENCE,
                     names=turn_names(tool_ctx(call=ctx, catalog=catalog, clock=clock), store, set(listed)))
    text = text_of(model_ended_answer(env, "malformed_request", "the model sent no claim draft",
                                      failed=["R-END: invalid"]).parts)
    assert ("I listed 2 E-series Volumes and 2 Dell Compellent Volumes, but did not read their read IOPS, write IOPS, "
            "read throughput, write throughput, read latency and write latency." in text), text
    assert "You can ask me to show" not in text and "could not make an answer" not in text, text


def test_a_name_the_search_found_whole_is_no_platform_word_and_its_objects_are_asked(volumes, run, ctx, store,
                                                                                      clock, catalog):
    # 10df3064: 'SIM - eseries' found by a search scoped to volumes (kept nothing); every E-series and Compellent
    # volume listed by platform and read in one table, which passed every check
    listed = run("list_objects", {"scope": {"platforms": ["eseries", "compellent"], "kind": "volume"}})
    offered = run("capabilities", {"scope": {"kind": "volume", "platforms": ["eseries", "compellent"]},
                                   "kind_of": "metrics"}).refs_out.measure_refs
    table = run("read_table", {"selection_ref": listed.refs_out.selection_ref,
                               "columns": [[one.ref for one in offered if one.label == label] for label in SIX],
                               "period": LAST_WEEK, "values": "avg"}).refs_out.result_ref
    answered = [("search_objects", {"query": "SIM - eseries", "candidates_found": 1, "listed": 0,
                                    "matched": "exact name"})]
    said = tool_ctx(call=ctx, sentence=SENTENCE, catalog=catalog, clock=clock)
    fresh = {listed.refs_out.result_ref, table}
    named = list(asked_scope(said, leave_out=held_names(said, store, fresh, answered)))
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog, fresh_results=fresh,
                     sentence=SENTENCE, named=named, answered=answered,
                     names=turn_names(tool_ctx(call=ctx, catalog=catalog, clock=clock), store, fresh))
    composed = compose_answer([{"kind": "count", "result_refs": [table]}], env)
    gaps = coverage_gaps(composed, env)
    assert not any(one.as_ == "platform" and "eseries" in one.platforms for one in named), named
    assert "SIM - eseries was found but not answered" in [gap.said for gap in gaps], [gap.said for gap in gaps]
    assert any("search_objects for the name and no scope" in gap.told for gap in gaps)
