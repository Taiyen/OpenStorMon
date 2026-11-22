"""A refusal that a later, corrected read put right is not the answer; a set a listing found answers a "which one"
question directly; and a turn's labels come from the metadata cache alone, asking NG nothing."""

from __future__ import annotations

from typing import Any

from pyxbotagent.agent.loop import ToolRefusal
from pyxbotagent.agent.runner import model_check_line, put_right_reads, turn_names
from pyxbotagent.adapters.verify import Verification
from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity

ITEMS = "architecture/items"


def _compose(ctx, store, clock, drafts: list[dict[str, Any]], refusals: list[SeenRefusal] = ()) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     refusals=list(refusals), fresh_results={one.ref for one in store.list_results(ctx)})
    message = build_message(compose_answer(drafts, env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def _listing(run, estate) -> str:
    estate.architecture()
    estate.ng.add("POST", ITEMS, body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "page": 1, "limit": 1000},
                  response={"count": 0, "page": 1, "limit": 1000, "items": []})
    return run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}},
               sentence="list the VMware VMs").answer.refs_out.result_ref


def _steps(*steps: tuple[str, bool, str | None, list[str]]) -> list[dict[str, Any]]:
    return [{"step": index, "kind": "tool", "tool": tool, "summary": "", "refs_in": [], "refs_out": refs, "ms": 0,
             "ok": ok, "refusal_code": code} for index, (tool, ok, code, refs) in enumerate(steps, start=1)]


WORDS_REFUSED = ToolRefusal("list_objects", "unknown_scope_value", "platform 'vmware' is not of class 'storage'.",
                            (), {"platform": "vmware", "class": "virtualization"})


def test_a_later_read_of_the_same_thing_puts_a_refusal_of_the_words_right(run, estate, store, ctx, clock):
    ref = _listing(run, estate)
    trace = _steps(("list_objects", False, "unknown_scope_value", []), ("list_objects", True, None, [ref]))
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    assert put_right_reads(trace, [WORDS_REFUSED], store, tctx) == [ref]
    # a refusal about the data is a fact of the data and stays the answer
    data_refused = ToolRefusal("list_objects", "unknown_item", "not known", (), None)
    trace = _steps(("list_objects", False, "unknown_item", []), ("list_objects", True, None, [ref]))
    assert put_right_reads(trace, [data_refused], store, tctx) == [None]
    # a later read of another kind did not read what was refused
    other_kind = WORDS_REFUSED._replace(detail={"platform": "vmware", "kind": "datastore"})
    trace = _steps(("list_objects", False, "unknown_scope_value", []), ("list_objects", True, None, [ref]))
    assert put_right_reads(trace, [other_kind], store, tctx) == [None]
    # a read before the refusal puts nothing right
    trace = _steps(("list_objects", True, None, [ref]), ("list_objects", False, "unknown_scope_value", []))
    assert put_right_reads(trace, [WORDS_REFUSED], store, tctx) == [None]


def test_the_read_that_put_the_words_right_answers_in_place_of_the_refusal(run, estate, store, ctx, clock):
    ref = _listing(run, estate)
    seen = SeenRefusal.of(WORDS_REFUSED.tool, WORDS_REFUSED.code, WORDS_REFUSED.message, detail=WORDS_REFUSED.detail,
                          put_right_by=ref)
    message = _compose(ctx, store, clock, [{"kind": "unavailable", "result_refs": [],
                                            "unavailable_reason": "unknown_scope_value"}], [seen])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 0
    assert "class" not in claim["text"] and "storage" not in claim["text"]
    assert any("put right" not in one and "a later call of it read" in one for one in claim["verification"]["checks"])


def test_a_refusal_nothing_put_right_is_still_said(run, estate, store, ctx, clock):
    _listing(run, estate)
    seen = SeenRefusal.of(WORDS_REFUSED.tool, WORDS_REFUSED.code, WORDS_REFUSED.message, detail=WORDS_REFUSED.detail)
    [claim] = _compose(ctx, store, clock, [{"kind": "unavailable", "result_refs": [],
                                            "unavailable_reason": "unknown_scope_value"}], [seen])["claims"]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "unknown_scope_value"


def _question(*refs: str) -> dict[str, Any]:
    return {"kind": "question", "result_refs": [],
            "question": {"text": "Which one?", "options": [{"object_ref": one} for one in refs],
                         "why": "ambiguous_object", "allow_free_text": True}}


def test_a_question_over_the_members_of_a_listed_set_is_answered_with_the_set(run, estate, store, ctx, clock):
    rows = [dict(estate.found(f"id-{n}", f"db0{n}", "vmware", "vm"), matched_ips=[f"10.22.111.{n}"]) for n in range(3)]
    estate.ng.add("GET", "architecture/search", params={"ip_op": "prefix", "limit": 200, "ip": "10.22"},
                  response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 3, "limit": 200},
                            "items": rows})
    answer = run("find_by_address", {"value": "10.22", "operator": "prefix"},
                 sentence="find IP starts with 10.22").answer
    refs = [one.ref for one in answer.refs_out.object_refs]
    message = _compose(ctx, store, clock, [_question(*refs)])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 3
    assert any(one.startswith("R-OPTIONS-FROM-RESULTS: the options were members of the set")
               for one in claim["verification"]["checks"])
    assert message["blocks"][0]["type"] == "table"


def test_candidates_of_one_address_are_still_asked_about(run, estate, store, ctx, clock):
    rows = [dict(estate.found("id-a", "db01", "vmware", "vm"), matched_ips=["10.22.111.5"]),
            dict(estate.found("id-b", "db02", "vmware", "vm"), matched_ips=["10.22.111.5"])]
    estate.ng.add("GET", "architecture/search", params={"ip_op": "eq", "limit": 10, "ip": "10.22.111.5"},
                  response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 2, "limit": 10},
                            "items": rows})
    answer = run("find_by_address", {"value": "10.22.111.5"}, sentence="What is 10.22.111.5?").answer
    refs = [one["ref"] for one in answer.extras["candidates"]]
    [claim] = _compose(ctx, store, clock, [_question(*refs)])["claims"]
    assert claim["kind"] == "question" and len(claim["options"]) == 2


def test_the_names_of_a_turn_come_from_the_cache_and_ask_ng_nothing(estate, store, ctx, clock, fake_ng):
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    # a cold cache: no names, and no request of its own
    names = turn_names(tctx, store, set())
    assert names.platform_label("vmware") is None and fake_ng.requests == []
    # a cache the tools of the turn warmed: NG's labels, still without a request
    estate.architecture()
    identity.ng_metadata(tctx, fake_ng).kinds_of("vmware")
    asked = len(fake_ng.requests)
    names = turn_names(tctx, store, set())
    assert (names.platform_label("vmware"), names.class_label("virtualization")) == ("VMware", "Virtualization")
    assert names.kind_label("vmware", "vm") in (None, "VMs")
    assert len(fake_ng.requests) == asked


def test_the_trace_says_how_the_model_was_checked():
    checks = [{"name": "reachable", "ok": True, "note": None}, {"name": "tool_call_roundtrip", "ok": False,
                                                                 "note": "answered in plain text 1 time"}]

    class Checked:
        def __init__(self, verification):
            self.connection_check = type("Check", (), {"verification": verification})()

    admitted = Verification(verified={"at": 1, "checks": checks[:1], "admitted": True})
    refused = Verification(verified={"at": 1, "checks": checks, "admitted": False}, refusal="did not call a tool")
    assert model_check_line(Checked(admitted)) == "model check: admitted (reachable ok)"
    assert model_check_line(Checked(refused)) == ("model check: not admitted (reachable ok, "
                                                  "tool_call_roundtrip failed)")
    # a stand-in model carries no check, and nothing is said
    assert model_check_line(object()) is None and model_check_line(Checked(None)) is None
