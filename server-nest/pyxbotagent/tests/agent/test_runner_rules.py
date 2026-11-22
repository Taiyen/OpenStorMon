"""The page's object seeds from its item id (one NG call, label never picked as the object), and a request for a
conversation the store no longer holds is refused, never silently restarted."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import PAGE_NOT_READ, PAGE_NOT_VISIBLE, run_turn
from pyxbotagent.core.ask import AnswerToQuestion, PageContext
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import CONVERSATION_NOT_HELD, EARLIER_PART_NOT_HELD, ConversationNotHeld
from pyxbotagent.core.ids import new_uuid, run_floor
from pyxbotagent.core.refs import ObjectRef, Origin, Parent
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.testing import MemoryStore, ask_request, chat_context, credentials

TODAY = {"kind": "calendar", "calendar": "today"}
#: The browser's words for the page: they must never pick the object.
PAGE_LABEL = "label-the-browser-sent"


def _page(item_id: str | None = "vm-app01") -> PageContext:
    return PageContext(item_id=item_id, label=PAGE_LABEL, kind="vm", platform="vmware")


def _ng_row(item_id: str = "vm-app01", name: str = "app01") -> dict:
    """One row of NG's typed configuration answer, as NG shapes it."""
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "parent": "cluster-a",
            "configuration": {}}


def _access(fake_ng, item_id: str = "vm-app01", **answer) -> None:
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": [item_id], "typed": True, "properties": []}, **answer)


def _value(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def _read(obj: str, measure: str):
    return tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure, "period": TODAY}))


def _compose(*claims: dict):
    return tool_calls(("compose_answer", {"claims": list(claims)}))


def _state(model) -> str:
    """The state of the conversation as the model read it on its first call."""
    return next(one["content"] for one in model.requests[0]["messages"]
                if one["role"] == "system" and str(one["content"]).startswith("Now:"))


def test_the_page_object_comes_from_its_item_id_and_the_model_reads_only_its_ref(turn, store, ctx, fake_ng, clock,
                                                                                   kit):
    measure = kit.seed_cpu(store, ctx)
    _access(fake_ng, response=[_ng_row()])
    message, model = turn("What is its CPU today?", [_read("o_1", measure), _compose(_value("o_1", "r_1", measure))],
                          page_context=_page())
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["value"]["number"] == 25.0
    obj = store.get_object_ref(ctx, "o_1")
    assert (obj.item_id, obj.name, obj.status, obj.origin.how, obj.verified_by) == (
        "vm-app01", "app01", "determined", "page", "page")
    assert obj.access_checked_at == clock()
    state = _state(model)
    assert "the page of o_1" in state and "o_1 app01 · vm · vmware" in state
    seen = json.dumps(model.requests)
    assert "vm-app01" not in seen and PAGE_LABEL not in seen
    asked = [(method, path) for method, path, _ in fake_ng.requests]
    # only the page's object goes through configuration; the rest are label lookups for the turn's rows
    assert asked[0] == ("POST", CONFIGURATION_PATH)
    assert all(path.startswith("architecture/class") for _method, path in asked[1:])
    # The cold page binding checks both platforms' kind vocabulary before choosing the page as the subject.
    assert sum(1 for _method, path in asked if path.endswith("/subsystems")) == 2
    assert "vm-app01" not in json.dumps(message["trace"])


@pytest.mark.parametrize("answer, said", [
    ({"error": {"status": 403, "kind": "status", "body": "Item not visible"}}, PAGE_NOT_VISIBLE),
    ({"error": {"status": None, "kind": "timeout"}}, PAGE_NOT_READ),
    ({"response": [{"item_id": "vm-app01", "label": "app01"}]}, PAGE_NOT_READ),
])
def test_a_page_object_ng_does_not_show_seeds_nothing_and_no_name_stands_in(turn, store, ctx, fake_ng, answer, said):
    _access(fake_ng, **answer)
    # the draft names no result the conversation holds: the model is asked once to put it right and sends it again
    message, model = turn("What is its CPU today?", [_compose({"kind": "value", "result_refs": ["r_1"]})] * 2,
                          page_context=_page())
    assert store.object_refs_for_item(ctx, "vm-app01") == []
    assert said in _state(model)
    seen = json.dumps(model.requests)
    assert PAGE_LABEL not in seen and "vm-app01" not in seen and "Item not visible" not in seen
    assert any(step["summary"] == "page: its object is not held" for step in message["trace"])


@pytest.mark.parametrize("status, after", [("candidate", "determined"), ("confirmed", "confirmed")])
def test_a_ref_the_thread_holds_for_the_page_item_becomes_the_page_object_without_asking_ng(turn, store, ctx,
                                                                                            kit, status, after):
    """The page names a ref the thread already holds, so no NG call is needed."""
    measure = kit.seed_cpu(store, ctx)
    ref = store.allocate_ref(ctx, "o")
    store.put_object_ref(ctx, ObjectRef(
        ref=ref, item_id="vm-db01-a", platform="vmware", kind="vm", name="db01",
        parent=Parent(item_id="p-cluster-a", name="cluster-a"), verified_by="search", verified_at=1,
        status=status, candidates_found=2, origin=Origin(turn_seq=1, how="named", phrase="db01")))
    message, model = turn("And its CPU today?", [_read(ref, measure), _compose(_value(ref, "r_1", measure))],
                          page_context=_page("vm-db01-a"))  # FakeNg has no recording: a call would fail the test
    obj = store.get_object_ref(ctx, ref)
    assert obj.status == after and obj.origin.how == ("page" if status == "candidate" else "named")
    assert f"the page of {ref}" in _state(model)
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 12.0


def test_a_page_without_an_item_id_is_said_in_words_and_seeds_nothing(turn, store, ctx, fake_ng):
    message, model = turn("What runs here?", [_compose({"kind": "value", "result_refs": ["r_1"]})] * 2,
                          page_context=_page(None))
    assert store.list_object_refs(ctx) == [] and fake_ng.requests == []
    assert PAGE_LABEL in _state(model)


def _runtime(store: MemoryStore, clock, fake_ng, agent_catalog) -> Runtime:
    return Runtime(config=Config(), clock=clock, store=store, catalog=agent_catalog,
                   ng_factory=lambda ctx, creds: fake_ng)


def _ask(runtime: Runtime, world, kit, message: str, steps: list, **fields):
    adapter = ScriptedAdapter(steps)
    request = ask_request(message, credentials=credentials(model=kit.model_config()), turn_token=new_uuid(),
                          **fields)
    return run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=world.registry,
                    environ={}), adapter


def test_a_reply_to_a_question_in_a_thread_the_service_does_not_hold_is_refused_not_started_anew(
        clock, fake_ng, agent_catalog, world, kit):
    """A click on a question from before the restart: refused, nothing opened, no model asked."""
    store = MemoryStore(clock=clock, floor=run_floor(clock()))
    runtime = _runtime(store, clock, fake_ng, agent_catalog)
    adapter = ScriptedAdapter([])
    request = ask_request("", credentials=credentials(model=kit.model_config()),
                          answer_to=AnswerToQuestion(question_id="q_2", option_id="1"))
    with pytest.raises(ConversationNotHeld) as refused:
        run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=world.registry, environ={})
    assert refused.value.code == "thread_not_found" and refused.value.message == CONVERSATION_NOT_HELD
    assert refused.value.message.startswith("This conversation is no longer held")
    assert store.get_thread(chat_context()) is None and adapter.requests == []


def test_any_message_in_a_thread_the_store_let_go_is_refused(clock, fake_ng, agent_catalog, world, kit):
    store = MemoryStore(clock=clock, max_threads=1)
    ctx = chat_context()
    store.open_thread(ctx)
    store.open_thread(chat_context(thread_id=new_uuid()))  # another window takes the only place
    assert store.get_thread(ctx) is None
    with pytest.raises(ConversationNotHeld):
        _ask(_runtime(store, clock, fake_ng, agent_catalog), world, kit, "And app02?", [])
    assert store.get_thread(ctx) is None


def test_after_a_restart_a_first_message_opens_the_thread_above_the_floor_and_an_old_question_is_refused(
        clock, fake_ng, agent_catalog, world, kit):
    floor = run_floor(clock())
    store = MemoryStore(clock=clock, floor=floor)
    runtime = _runtime(store, clock, fake_ng, agent_catalog)
    message, _ = _ask(runtime, world, kit, "Which db01 is busier?", [
        tool_calls(("search_objects", {"query": "db01"})),
        _compose({"kind": "question", "subject": {"object_refs": ["o_1", "o_2"], "selection_ref": None},
                  "result_refs": [], "question": {"text": "Which one?", "why": "ambiguous_object",
                                                  "allow_free_text": True,
                                                  "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}]}}),
    ])
    assert message["state"] == "ready"
    asked = message["claims"][0]["question_id"]
    assert int(asked.split("_")[1]) > floor  # a question the old window holds can never be this one
    ctx = chat_context()
    assert store.issued_before_start(ctx, "q_1") and not store.issued_before_start(ctx, asked)
    with pytest.raises(ConversationNotHeld) as refused:
        _ask(runtime, world, kit, "", [], answer_to=AnswerToQuestion(question_id="q_1", option_id="1"))
    assert refused.value.message == EARLIER_PART_NOT_HELD
