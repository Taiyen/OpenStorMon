"""One turn, one binding, one numbering of the model's calls: the round that puts drafts right keeps the same
binding and numbers on from the first round, and refusals are said as what happened, not a guess."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import prompt
from pyxbotagent.agent.loop import NOTHING_CONFIRMED
from pyxbotagent.agent.runner import PAGE_NOT_READ, PAGE_NOT_VISIBLE
from pyxbotagent.agent.turns import TurnOutput, book_for
from pyxbotagent.compose.base import CODE_WORDS, SeenRefusal, said_reason
from pyxbotagent.core.ask import PageContext
from pyxbotagent.compose.display import column
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.errors import FOR_PERSON, Refusal
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.core.refs import (Freshness, ObjectRef, Order, Origin, Recipe, Result, Selection, SelectionOrigin, Subject,
                             pending_data)
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.testing import ask_request

TODAY = {"kind": "calendar", "calendar": "today"}


def _compose(*claims: dict):
    return tool_calls(("compose_answer", {"claims": list(claims)}))


def _value(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def _unavailable(reason: str) -> dict:
    return {"kind": "unavailable", "result_refs": [], "unavailable_reason": reason}


def _read(obj: str, measure: str):
    return tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure, "period": TODAY}))


def test_the_second_round_numbers_its_model_calls_on_from_the_first(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read("o_1", measure),
        # a draft over a result nobody holds fails a check of meaning: the model is asked once to put it right
        _compose(_value("o_1", "r_9", measure)),
        _compose(_value("o_1", "r_1", measure)),
    ])
    assert message["claims"][0]["verification"]["passed"]
    assert [one["metadata"]["call_no"] for one in model.requests] == [1, 2, 3, 4]
    assert [one.call_no for one in store.list_model_calls(ctx)] == [1, 2, 3, 4]
    models = [step["summary"] for step in message["trace"] if step["kind"] == "model"]
    assert models[-1].startswith("model call 4:")


def test_a_turn_without_a_second_round_numbers_from_one(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    _message, model = turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})), _read("o_1", measure),
        _compose(_value("o_1", "r_1", measure))])
    assert [one["metadata"]["call_no"] for one in model.requests] == [1, 2, 3]
    assert [one.call_no for one in store.list_model_calls(ctx)] == [1, 2, 3]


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


def _stand_in(world, name: str) -> list[dict]:
    ran: list[dict] = []

    @world.registry.tool(name)
    def run(tctx, store, ng, args):
        ran.append(args)
        return ToolAnswer(tool=name, refs_out=RefsOut(result_ref=args.get("result_ref")), extras={})

    return ran


def test_the_second_round_holds_the_binding_the_turn_started_with(turn, world, store, clock):
    """A new read in the round that puts drafts right is still refused; the binding is decided only once."""
    _seed_a_long_list(store, clock)
    relations = _stand_in(world, "relations")
    _stand_in(world, "read_result")
    message, model = turn("showing all", [
        tool_calls(("read_result", {"result_ref": "r_1", "paging": {"offset": 20}})),
        _compose({"kind": "value", "result_refs": ["r_9"]}),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "parents"})),
        _compose(_unavailable("malformed_request")),
    ])
    assert relations == []
    told = [one for one in model.requests[3]["messages"] if one["role"] == "tool"][-1]["content"]
    assert '"continues": "r_1"' in told
    bound = [step for step in message["trace"] if step["kind"] == "check"
             and "nothing new is read for it" in step["summary"]]
    assert len(bound) == 1


def test_the_model_reads_the_working_state_right_after_the_instructions(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    turn("CPU of app01 today?", [tool_calls(("search_objects", {"query": "app01"})), _read("o_1", measure),
                                 _compose(_value("o_1", "r_1", measure))])
    _message, model = turn("And app02?", [_compose(_unavailable("unsupported")), _compose(_unavailable("unsupported"))])
    messages = model.requests[0]["messages"]
    assert messages[0]["cache_boundary"] and not any(one["cache_boundary"] for one in messages[1:])
    assert messages[1]["role"] == "system" and messages[1]["content"].startswith(prompt.WORKING_STATE_HEAD)
    assert "o_1 app01" in messages[1]["content"]
    assert messages[-2]["content"].startswith("Now:") and messages[-1] == prompt.chat_message("user", "And app02?")


def test_the_first_turn_reads_that_nothing_is_carried(turn):
    _message, model = turn("What is up?", [_compose(_unavailable("unsupported")), _compose(_unavailable("unsupported"))])
    messages = model.requests[0]["messages"]
    assert messages[1]["content"] == prompt.FIRST_TURN_STATE
    assert messages[-2]["content"].startswith("Now:")


def _page(item_id: str = "vm-app01") -> PageContext:
    return PageContext(item_id=item_id, label="the page", kind="vm", platform="vmware")


def _access(fake_ng, **answer) -> None:
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["vm-app01"], "typed": True, "properties": []}, **answer)


def _state(model) -> str:
    return next(one["content"] for one in model.requests[0]["messages"]
                if one["role"] == "system" and str(one["content"]).startswith("Now:"))


def test_an_object_ng_no_longer_holds_is_not_the_pages_object(turn, fake_ng):
    _access(fake_ng, error={"status": 404, "kind": "status", "body": "no items found"})
    _message, model = turn("CPU?", [_compose(_unavailable("unsupported")), _compose(_unavailable("unsupported"))], page_context=_page())
    assert PAGE_NOT_VISIBLE in _state(model)


def test_a_key_ng_refuses_is_not_said_as_an_object_you_may_not_see(turn, fake_ng):
    """The counterpart: NG refusing the key (401) is not NG hiding the object; the page's object was not read."""
    _access(fake_ng, error={"status": 401, "kind": "status", "body": "bad key"})
    _message, model = turn("CPU?", [_compose(_unavailable("unsupported")), _compose(_unavailable("unsupported"))], page_context=_page())
    assert PAGE_NOT_READ in _state(model) and PAGE_NOT_VISIBLE not in _state(model)


def test_the_choice_first_refusal_is_said_to_the_person_as_it_stands(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _ = turn("CPU of db01 today?", [
        tool_calls(("search_objects", {"query": "db01"})),
        tool_calls(("read_metrics", {"subject": {"object_refs": ["o_1", "o_2"]}, "measure_ref": measure,
                                     "period": TODAY})),
        _compose(_unavailable("ambiguous_subject")),
    ])
    claim = message["claims"][0]
    assert claim["reason_code"] == "ambiguous_subject"
    assert claim["text"] == ("I could not answer this for db01: more than one object wears the name db01, and which "
                             "one is meant has not been chosen yet, so nothing was read about any of them.")


def test_nothing_confirmed_is_said_and_asks_which_object(turn, world, store, ctx, clock):
    """An object only come across, never confirmed: "it" points at nothing, and the person is asked which one."""
    _seed_a_long_list(store, clock)
    _stand_in(world, "relations")
    hidden = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="host-x", platform="vmware", kind="esxi",
                       name="esxi-09", verified_by="listing", verified_at=clock(), status="determined",
                       candidates_found=1, origin=Origin(turn_seq=1, how="listed"))
    store.put_object_ref(ctx, hidden)
    message, model = turn("Which VMs run on it?", [
        tool_calls(("relations", {"object_ref": hidden.ref, "direction": "children"})),
        _compose(_unavailable("ambiguous_subject")),
    ])
    told = [one for one in model.requests[1]["messages"] if one["role"] == "tool"][-1]["content"]
    assert f'"{FOR_PERSON}": true' in told
    # the answer is not about the object that was only come across, so it is not named as its subject
    claim = message["claims"][0]
    assert claim["text"] == ("I could not answer this question: nothing earlier was confirmed that this could point "
                             "at. Which object do you mean?")
    assert claim["subject"]["object_refs"] == []


def test_a_refusal_about_the_assistants_own_call_is_said_in_its_codes_words(turn, world):
    """The counterpart: a tool's malformed_request quotes what the model sent; the person reads the code's words."""

    @world.registry.tool("list_objects")
    def list_objects(tctx, store, ng, args):
        raise Refusal("malformed_request", "scope.kind 'vmz' is not a kind; send one of vm, esxi")

    message, _ = turn("List the VMs.", [tool_calls(("list_objects", {"scope": {"kind": "vmz"}})),
                                        _compose(_unavailable("malformed_request"))])
    assert message["claims"][0]["text"] == f"I could not answer this question: {CODE_WORDS['malformed_request']}."


def test_the_same_code_marked_for_the_person_keeps_its_sentence():
    said = "The question asks for the rest of what the last answer showed (25 VMs 20 of 25)."
    marked = SeenRefusal.of("relations", "malformed_request", said, detail={FOR_PERSON: True})
    plain = SeenRefusal.of("relations", "malformed_request", said, detail={})
    assert marked.for_person and not plain.for_person
    assert said_reason(said, code="malformed_request", for_person=True) == said
    assert said_reason(said, code="malformed_request") == CODE_WORDS["malformed_request"]


def test_a_refusal_raised_for_the_person_carries_the_mark_beside_its_next_step():
    refused = Refusal("ambiguous_subject", NOTHING_CONFIRMED, detail={"object_refs": ["o_1"]}, next_step="Ask.",
                      for_person=True)
    assert refused.detail == {"object_refs": ["o_1"], "next_step": "Ask.", FOR_PERSON: True}
    assert FOR_PERSON not in (Refusal("ambiguous_subject", "x", next_step="Ask.").detail or {})


def test_access_ng_did_not_confirm_and_a_value_ng_does_not_record_are_said_as_what_happened():
    assert said_reason("the public API refused access to 6947625b-1111-2222-3333-444455556666.",
                       code="no_access") == CODE_WORDS["no_access"]
    assert said_reason("the condition in conditions[0] has no value 'running_x' (result_ref r_2)",
                       code="unknown_scope_value") == "a value was asked for that NG does not record here"
    # the counterpart: a clean sentence of the tool is said word for word
    assert said_reason("NG has no value running for Power state here.", code="unknown_scope_value") == (
        "NG has no value running for Power state here.")


def test_an_unseen_object_after_a_confirmed_subject_is_said_as_not_shown(store, ctx, tctx):
    """Counterpart: with a subject already confirmed, an object only come across is refused as never shown."""
    from pyxbotagent.agent.loop import TurnBinding
    from pyxbotagent.core.threads import MessageRecord, working_state

    first, second = store.allocate_ref(ctx, "o"), store.allocate_ref(ctx, "o")
    named = ObjectRef(ref=first, item_id="vm-app01", platform="vmware", kind="vm", name="app01", verified_by="search",
                      verified_at=1, status="determined", candidates_found=1,
                      origin=Origin(turn_seq=1, how="named", phrase="app01"))
    listed = ObjectRef(ref=second, item_id="host-1", platform="vmware", kind="esxi", name="esxi-01",
                       verified_by="listing", verified_at=1, status="determined", candidates_found=1,
                       origin=Origin(turn_seq=1, how="listed"))
    for one in (named, listed):
        store.put_object_ref(ctx, one)
    records = [MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=1, role="user", text="CPU of app01",
                             created_at=1),
               MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=1, role="assistant", created_at=1,
                             message={"claims": [{"kind": "value", "subject": {"object_refs": [first],
                                                                               "selection_ref": None},
                                                  "verification": {"passed": True}, "text": "x",
                                                  "source": {"result_refs": []}}],
                                      "blocks": [], "trace": []})]
    state = working_state(records, turn_seq=2, objects=[named, listed])
    assert state.focus.state == "confirmed"
    binding = TurnBinding("Which VMs run on it?", state, turn_seq=2)
    try:
        binding.check("relations", {"object_ref": second, "direction": "children"}, store=store, tctx=tctx,
                      made_now=set())
    except Refusal as refused:
        assert refused.message.startswith("No earlier answer showed esxi-01")
        assert refused.message != NOTHING_CONFIRMED and refused.detail[FOR_PERSON] is True
    else:
        raise AssertionError("an object nobody was shown was read")
