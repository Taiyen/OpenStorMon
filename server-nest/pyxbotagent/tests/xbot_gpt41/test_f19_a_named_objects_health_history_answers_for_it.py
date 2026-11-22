"""F19 (families names round, 10 Oct): "Which health problems did lnx-jira-420 have in the last month?" read
health_history for the one named object and drafted one count over it; the answer check still said the object was
named and not answered. Health history read for one object answers for it, as its recorded changes do."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import unanswered_named
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules
from tests.xbot_health_history.test_the_health_ng_recorded_over_a_period_is_read_and_ranked import HistoryNg

load_tool_modules()

HOUR = 3_600_000
LAST_MONTH = {"kind": "rolling", "rolling": "lastMonth"}
NAMED = {"jira": ("vm-420", "lnx-jira-420", "vmware", "vm", "virtualization"),
         "brocade": ("brcd-01", "brocade01", "sanbrcd", "device", "san")}


def history_of(item: str, name: str, platform: str, kind: str) -> list[dict[str, Any]]:
    return [{"item_id": item, "label": name, "hw_type": platform, "subsystem": kind, "changes": 2, "periods": 2,
             "ms_in_state": {"warning": 5 * HOUR}, "events_total": 2,
             "events": [{"status": "warning", "started_at": 1_788_000_000_000, "ended_at": 1_788_018_000_000,
                         "reason": "memory ballooning"}]}]


def named(store, ctx, clock, which: str) -> ObjectRef:
    item, name, platform, kind, class_ = NAMED[which]
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item, class_=class_, platform=platform, kind=kind,
                    name=name, verified_by="search", verified_at=clock(), status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, obj)
    return obj


def answered(store, ctx, clock, obj: ObjectRef, rows: list[dict[str, Any]], draft: dict[str, Any], *,
             estate: bool = False) -> tuple[list[ObjectRef], Any]:
    sentence = f"Which health problems did {obj.name} have in the last month?"
    ng = HistoryNg(rows=rows)
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
    # the whole estate's history, or the one read for the named object
    outcome = REGISTRY.call("health_history", tctx, store, ng, {
        **({} if estate else {"subject": {"object_refs": [obj.ref]}}), "period": LAST_MONTH})
    assert outcome.ok, outcome.refusal
    result = outcome.answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result}, sentence=sentence,
                     asked=[{"form": "which", "about": [obj.ref], "quantity": "health problems"}])
    composed = compose_answer([{**draft, "result_refs": [result]}], env)
    assert composed.verified == len(composed.parts), [part.claim["verification"] for part in composed.parts]
    return unanswered_named(composed, store, ctx, 1), composed


@pytest.mark.parametrize("which", ["jira", "brocade"])
@pytest.mark.parametrize("draft", [
    {"kind": "count", "subject": {"object_refs": ["o_1"]}},  # as the model drafted it
    {"kind": "count"},  # naming no subject
])
def test_the_health_history_read_for_a_named_object_answers_for_it(store, ctx, clock, which, draft):
    obj = named(store, ctx, clock, which)
    item, name, platform, kind, _class = NAMED[which]
    left, _composed = answered(store, ctx, clock, obj, history_of(item, name, platform, kind), draft)
    assert left == []


def test_no_problem_recorded_for_a_named_object_answers_for_it_too(store, ctx, clock):
    obj = named(store, ctx, clock, "jira")
    left, _composed = answered(store, ctx, clock, obj, [], {"kind": "absence"})
    assert left == []


def test_counterexample_a_named_object_the_history_was_not_read_for_is_still_not_answered(store, ctx, clock):
    jira = named(store, ctx, clock, "jira")
    brocade = named(store, ctx, clock, "brocade")
    item, name, platform, kind, _class = NAMED["jira"]
    left, _composed = answered(store, ctx, clock, jira, history_of(item, name, platform, kind), {"kind": "count"})
    assert [one.ref for one in left] == [brocade.ref]


def test_counterexample_the_whole_estates_history_does_not_answer_for_one_named_object(store, ctx, clock):
    obj = named(store, ctx, clock, "jira")
    item, name, platform, kind, _class = NAMED["jira"]
    rows = history_of(item, name, platform, kind) + history_of("other", "lnx-other", platform, kind)
    left, _composed = answered(store, ctx, clock, obj, rows, {"kind": "count"}, estate=True)
    assert [one.ref for one in left] == [obj.ref]


QUIET = {"changes": 0, "periods": 0, "ms_in_state": {}, "events": [], "events_total": 0}


def quiet_row(which: str) -> dict[str, Any]:
    item, name, platform, kind, _class = NAMED[which]
    return {"item_id": item, "label": name, "hw_type": platform, "subsystem": kind, **QUIET}


@pytest.mark.parametrize("draft", [{"kind": "count"}, {"kind": "absence"}])
def test_a_healthy_named_object_ng_answers_with_an_empty_history_has_no_problem_counted(store, ctx, clock, draft):
    # NG answers every asked object, one with no recorded problem too (periods 0, no events)
    obj = named(store, ctx, clock, "jira")
    left, composed = answered(store, ctx, clock, obj, [quiet_row("jira")], draft)
    assert left == []
    texts = " ".join(str(part.claim.get("text")) for part in composed.parts)
    assert "1 " not in texts and "with a recorded health problem" not in texts.replace("no ", ""), texts


def test_counterexample_a_problem_begun_before_the_window_is_still_one(store, ctx, clock):
    obj = named(store, ctx, clock, "jira")
    item, name, platform, kind, _class = NAMED["jira"]
    still_open = {"item_id": item, "label": name, "hw_type": platform, "subsystem": kind, "changes": 0,
                  "periods": 1, "ms_in_state": {"error": 30 * 24 * HOUR}, "events_total": 1,
                  "events": [{"status": "error", "started_at": 1_780_000_000_000, "ended_at": None,
                              "reason": "datastore unreachable"}]}
    left, composed = answered(store, ctx, clock, obj, [still_open], {"kind": "count"})
    assert left == [] and composed.parts[0].claim.get("count") == 1, composed.parts[0].claim


def test_counterexample_a_top_one_of_several_named_objects_answers_only_for_the_one_kept(store, ctx, clock):
    objs = [named(store, ctx, clock, which) for which in ("jira", "brocade")]
    rows = [{**history_of(*NAMED[which][:4])[0], "changes": changes} for which, changes in (("jira", 3),
                                                                                          ("brocade", 1))]
    ng = HistoryNg(rows=rows)
    sentence = "Which of lnx-jira-420 and brocade01 had the most health problems in the last month?"
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("health_history", tctx, store, ng, {
        "subject": {"object_refs": [one.ref for one in objs]}, "period": LAST_MONTH,
        "ordering": {"by": "changes", "direction": "desc", "limit": 1}})
    assert outcome.ok, outcome.refusal
    result = outcome.answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result}, sentence=sentence)
    composed = compose_answer([{"kind": "count", "result_refs": [result]}], env)
    assert objs[1].ref in [one.ref for one in unanswered_named(composed, store, ctx, 1)]


def test_the_fewest_problems_first_ranks_a_named_object_with_none(store, ctx, clock):
    # review 11 Oct: NG answers each asked object; one with no problem is the first of the fewest, never left out
    jira, brocade = named(store, ctx, clock, "jira"), named(store, ctx, clock, "brocade")
    rows = [quiet_row("jira"), history_of(*NAMED["brocade"][:4])[0]]
    tctx = tool_ctx(call=ctx, sentence="Which of them had the fewest health problems last month?",
                    catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("health_history", tctx, store, HistoryNg(rows=rows), {
        "subject": {"object_refs": [jira.ref, brocade.ref]}, "period": LAST_MONTH,
        "ordering": {"by": "changes", "direction": "asc", "limit": 1}})
    assert outcome.ok, outcome.refusal
    held = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["rows"]
    assert [(row["name"], row["changes"]) for row in held] == [("lnx-jira-420", 0)]


def test_a_listing_with_nothing_cut_covers_every_named_object_it_was_read_for(store, ctx, clock):
    # review 11 Oct: a read that says it ranked yet cut nothing (outside 0) still answers for each object
    from pyxbotagent.core.refs import Narrowed
    jira, brocade = named(store, ctx, clock, "jira"), named(store, ctx, clock, "brocade")
    rows = history_of(*NAMED["jira"][:4]) + history_of(*NAMED["brocade"][:4])
    tctx = tool_ctx(call=ctx, sentence="Which health problems did lnx-jira-420 and brocade01 have last month?",
                    catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("health_history", tctx, store, HistoryNg(rows=rows), {
        "subject": {"object_refs": [jira.ref, brocade.ref]}, "period": LAST_MONTH})
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    store.put_result(ctx, result.model_copy(update={"narrowed": Narrowed(by="ranking", asked=2, outside=0)}),
                     store.read_result_data(ctx, result.ref))
    env = ComposeEnv(ctx=ctx, store=store, ng=HistoryNg(rows=rows), clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result.ref}, sentence=tctx.sentence)
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    assert unanswered_named(composed, store, ctx, 1) == []
