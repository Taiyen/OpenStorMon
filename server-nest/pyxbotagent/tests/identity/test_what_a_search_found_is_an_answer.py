"""A search's own stored result answers existence/count questions about what it found, including a "which one"
question whose only option the words already decided; candidates and refused operations still ask/refuse as before."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog

ADDRESS = "10.22.111.87"


def _compose(ctx, store, clock, drafts: list[dict[str, Any]], *, fresh: set[str],
             refusals: list[SeenRefusal] = ()) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     refusals=list(refusals), fresh_results=fresh)
    message = build_message(compose_answer(drafts, env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _question(*refs: str) -> dict[str, Any]:
    return {"kind": "question", "result_refs": [], "question": {
        "text": "Which one?", "options": [{"object_ref": one} for one in refs], "why": "ambiguous_object",
        "allow_free_text": True}}


def _address_search(estate, *rows: dict[str, Any]) -> None:
    estate.ng.add("GET", "architecture/search", params={"ip_op": "eq", "limit": 10, "ip": ADDRESS},
                  response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": len(rows),
                                         "limit": 10}, "items": list(rows)})


def _host(estate, item_id: str, name: str, kind: str = "vm") -> dict[str, Any]:
    return dict(estate.found(item_id, name, "vmware", kind, parent="esx-a"), matched_ips=[ADDRESS])


def test_an_address_search_keeps_its_objects_with_the_address_each_matched(run, estate, store, ctx):
    _address_search(estate, _host(estate, "vm-7", "hvehost7"))
    answer = run("find_by_address", {"value": ADDRESS}, sentence=f"find the host at {ADDRESS}").answer
    ref = answer.refs_out.result_ref
    assert ref is not None and answer.refs_out.selection_ref is None
    result = store.get_result(ctx, ref)
    assert result.tool == "find_by_address" and result.complete and result.summary["count"] == 1
    [row] = store.read_result_data(ctx, ref)["rows"]
    assert (row["name"], row["matched_ip"], row["ref"]) == ("hvehost7", ADDRESS, answer.refs_out.object_refs[0].ref)
    assert "matched_ip" in [column.key for column in result.columns]


def test_what_is_a_name_is_answered_from_the_search_that_found_it(run, estate, store, ctx, clock):
    estate.search("hvehost7", estate.found("vm-7", "hvehost7", "vmware", "vm", parent="esx-a"))
    answer = run("search_objects", {"query": "hvehost7"}, sentence="What is hvehost7?").answer
    ref = answer.refs_out.result_ref
    assert ref is not None and answer.refs_out.object_refs[0].status == "determined"
    message = _compose(ctx, store, clock, [{"kind": "existence", "result_refs": [ref], "row": {"position": 0}}],
                       fresh={ref})
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"], claim
    assert claim["name"] == "hvehost7" and "vm" in claim["text"] and "vmware" in claim["text"]


def test_counterexample_a_name_nothing_wears_keeps_the_statement_of_nothing(run, estate, store, ctx):
    estate.search("nosuchhost").near("nosuchhost")
    answer = run("search_objects", {"query": "nosuchhost"}, sentence="What is nosuchhost?").answer
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.empty is not None and result.row_count == 0


def test_a_question_whose_one_option_the_words_decided_is_answered_with_what_was_found(run, estate, store, ctx,
                                                                                         clock):
    _address_search(estate, _host(estate, "vm-7", "hvehost7"))
    answer = run("find_by_address", {"value": ADDRESS}, sentence=f"find the host at {ADDRESS}").answer
    [found] = answer.refs_out.object_refs
    assert found.status == "determined"
    message = _compose(ctx, store, clock, [_question(found.ref)], fresh={answer.refs_out.result_ref})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 1 and claim["verification"]["passed"]
    [block] = message["blocks"]
    assert block["type"] == "table"
    heads = [column["label"] for column in block["config"]["columns"]]
    assert "Matched address" in heads
    assert ADDRESS in str(block["config"]["rows_inline"]) and "not read" not in claim["text"]


def test_counterexample_candidates_of_one_address_are_still_asked_about(run, estate, store, ctx, clock):
    _address_search(estate, _host(estate, "vm-a", "db01"), _host(estate, "vm-b", "db02"))
    answer = run("find_by_address", {"value": ADDRESS}, sentence=f"What is {ADDRESS}?").answer
    refs = [one.ref for one in answer.refs_out.object_refs]
    assert {one.status for one in answer.refs_out.object_refs} == {"candidate"}
    [claim] = _compose(ctx, store, clock, [_question(*refs)], fresh={answer.refs_out.result_ref})["claims"]
    assert claim["kind"] == "question" and len(claim["options"]) == 2


def test_counterexample_a_decided_object_an_operation_was_refused_for_is_not_listed(run, estate, store, ctx,
                                                                                     clock):
    _address_search(estate, _host(estate, "vm-7", "hvehost7"))
    answer = run("find_by_address", {"value": ADDRESS}, sentence=f"find the host at {ADDRESS} and advise").answer
    [found] = answer.refs_out.object_refs
    refused = SeenRefusal.of("advisor", "unsupported", "NG's advisor does not cover it.", refs=(found.ref,))
    message = _compose(ctx, store, clock, [_question(found.ref)], fresh={answer.refs_out.result_ref},
                       refusals=[refused])
    assert [one["kind"] for one in message["claims"]] != ["count"]
