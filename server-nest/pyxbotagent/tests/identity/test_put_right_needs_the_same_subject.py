"""A refusal is put right only by a later call naming the same refs (object/set/platform/kind); a refusal with no subject is never put right by another read."""

from __future__ import annotations

from typing import Any

from pyxbotagent.agent.loop import ToolRefusal
from pyxbotagent.agent.runner import put_right_reads
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog, tool_ctx


def _read(store, ctx, clock, *objects: str) -> str:
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    store.put_result(ctx, Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                                 subject=Subject(object_refs=list(objects), measure_refs=["m_1"]), shape="rows",
                                 columns=[], row_count=len(objects), summary={}, complete=True,
                                 freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
                     {"rows": []})
    return ref


def _step(ok: bool, refs_in: list[str], refs_out: list[str]) -> dict[str, Any]:
    return {"step": 0, "kind": "tool", "tool": "read_metrics", "summary": "", "refs_in": refs_in,
            "refs_out": refs_out, "ms": 0, "ok": ok, "refusal_code": None if ok else "malformed_request"}


def _refused(*refs: str, detail: Any = None) -> ToolRefusal:
    return ToolRefusal("read_metrics", "malformed_request", "The arguments do not match.", tuple(refs), detail)


def _trace(*steps: dict[str, Any]) -> list[dict[str, Any]]:
    return [{**one, "step": index} for index, one in enumerate(steps, start=1)]


def test_a_read_of_another_object_does_not_put_a_refusal_about_this_one_right(store, ctx, clock):
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    other = _read(store, ctx, clock, "o_2")
    trace = _trace(_step(False, ["o_1", "m_1"], []), _step(True, ["o_2", "m_1"], [other]))
    assert put_right_reads(trace, [_refused("o_1", "m_1")], store, tctx) == [None]


def test_counterexample_the_same_call_made_again_puts_it_right(store, ctx, clock):
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    again = _read(store, ctx, clock, "o_1")
    # the measure named beside the object is what is read of it, not the subject: another m_ still reads o_1
    trace = _trace(_step(False, ["o_1", "m_1"], []), _step(True, ["o_1", "m_2"], [again]))
    assert put_right_reads(trace, [_refused("o_1", "m_1")], store, tctx) == [again]


def test_a_set_is_its_own_subject(store, ctx, clock):
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    later = _read(store, ctx, clock, "o_1")
    trace = _trace(_step(False, ["s_1", "m_1"], []), _step(True, ["o_1", "m_1"], [later]))
    assert put_right_reads(trace, [_refused("s_1", "m_1")], store, tctx) == [None]


def test_a_refusal_that_names_no_subject_is_never_answered_by_another_read(store, ctx, clock):
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    later = _read(store, ctx, clock)
    trace = _trace(_step(False, ["m_1"], []), _step(True, ["m_1"], [later]))
    assert put_right_reads(trace, [_refused("m_1")], store, tctx) == [None]


def _compose_unavailable(store, ctx, clock, drafts: list[dict[str, Any]], refusals: list[Any]) -> dict[str, Any]:
    from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
    from pyxbotagent.core import schemas

    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     refusals=list(refusals), fresh_results={one.ref for one in store.list_results(ctx)})
    message = build_message(compose_answer(drafts, env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def _held(store, ctx, clock, item_id: str, name: str) -> str:
    from pyxbotagent.core.refs import ObjectRef, Origin

    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform="vmware", kind="vm", name=name,
                    verified_by="search", verified_at=clock(), status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, obj)
    return obj.ref


def _unavailable_about(message: dict[str, Any], ref: str) -> list[dict[str, Any]]:
    return [one for one in message["claims"] if one["kind"] == "unavailable" and ref in one["subject"]["object_refs"]]


def test_a_draft_about_one_object_is_not_answered_by_the_put_right_refusal_of_another(store, ctx, clock):
    from pyxbotagent.compose import SeenRefusal

    app01, app02 = _held(store, ctx, clock, "vm-1", "app01"), _held(store, ctx, clock, "vm-2", "app02")
    put_right = _read(store, ctx, clock, app02)
    about_b = SeenRefusal.of("read_metrics", "malformed_request", "The arguments do not match.", refs=(app02,),
                             put_right_by=put_right)
    about_a = SeenRefusal.of("read_metrics", "malformed_request", "The arguments do not match.", refs=(app01,))
    refusal = {"kind": "unavailable", "subject": {"object_refs": [app01], "selection_ref": None}, "result_refs": [],
               "unavailable_reason": "malformed_request"}
    other = {"kind": "count", "subject": {"object_refs": [], "selection_ref": None}, "result_refs": [put_right]}
    message = _compose_unavailable(store, ctx, clock, [refusal, other], [about_a, about_b])
    assert _unavailable_about(message, app01)


def test_counterexample_a_draft_whose_own_refusal_was_put_right_is_not_said(store, ctx, clock):
    from pyxbotagent.compose import SeenRefusal

    app01 = _held(store, ctx, clock, "vm-1", "app01")
    put_right = _read(store, ctx, clock, app01)
    about_a = SeenRefusal.of("read_metrics", "malformed_request", "The arguments do not match.", refs=(app01,),
                             put_right_by=put_right)
    refusal = {"kind": "unavailable", "subject": {"object_refs": [app01], "selection_ref": None}, "result_refs": [],
               "unavailable_reason": "malformed_request"}
    other = {"kind": "count", "subject": {"object_refs": [], "selection_ref": None}, "result_refs": [put_right]}
    message = _compose_unavailable(store, ctx, clock, [refusal, other], [about_a])
    assert not [one for one in message["claims"] if one["kind"] == "unavailable"
                and one.get("reason_code") == "malformed_request" and app01 in one["subject"]["object_refs"]
                and not one["verification"]["failed"]]
