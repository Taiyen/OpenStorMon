from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.core import schemas
from pyxbotagent.core.ask import Binding
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import BindingRefused
from pyxbotagent.core.refs import ObjectRef, Origin, Parent
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.threads import working_state
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.testing import MemoryStore, ask_request, chat_context, credentials
from pyxbotagent.testing.ng_rows import as_search_row, root_parent

TODAY = {"kind": "calendar", "calendar": "today"}
SEARCH_PATH = "architecture/search"


def _row(item_id: str, name: str, parent: str, parent_id: str) -> dict:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "class": "virtualization",
            **root_parent(parent, parent_id, kind="cluster"), "configuration": {}}


PROD_C1 = _row("vm-app-prod-c1", "app-prod", "cluster-a", "cl-a")
PROD_C2 = _row("vm-app-prod-c2", "app-prod", "cluster-dr", "cl-dr")
STAGING = _row("vm-app-staging-c1", "app-staging", "cluster-a", "cl-a")


def span(message: str, name: str, nth: int = 0) -> dict[str, int]:
    # spans are in UTF-16 code units, as the browser measures them
    at = -1
    for _ in range(nth + 1):
        at = message.index(name, at + 1)
    start = len(message[:at].encode("utf-16-le")) // 2
    return {"start": start, "end": start + len(name.encode("utf-16-le")) // 2}


def pick(message: str, name: str, item_id: str, *, platform: str | None = None, kind: str | None = None,
         nth: int = 0) -> Binding:
    return Binding.model_validate({"type": "object", "range": span(message, name, nth), "text": name,
                                   "target": {"item_id": item_id, "platform": platform, "kind": kind}})


def access(fake_ng, item_ids: list[str], **answer) -> None:
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": item_ids, "typed": True, "properties": []}, **answer)


def same_name(fake_ng, name: str, *, total: int, echo: bool = True) -> None:
    metadata = {"total": total}
    if echo:
        metadata["name_filter"] = {"version": 1, "op": "eq", "value": name}
    fake_ng.add("GET", SEARCH_PATH, params={"search": name, "name_op": "eq", "limit": 1},
                response={"items": [as_search_row(PROD_C1)], "metadata": metadata})


def read(obj: str, measure: str):
    return tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure, "period": TODAY}))


def value(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def compose(*claims: dict):
    return tool_calls(("compose_answer", {"claims": list(claims)}))


def state_of(model) -> str:
    return next(one["content"] for one in model.requests[0]["messages"]
                if one["role"] == "system" and str(one["content"]).startswith("Now:"))


def picks_of(message: dict) -> list[dict]:
    return [step for step in message["trace"] if step["kind"] == "check"
            and str(step["summary"]).startswith("editor pick:")]


@pytest.fixture
def values(kit, monkeypatch):
    monkeypatch.setitem(kit.VALUES, "vm-app-prod-c1", 12.0)
    monkeypatch.setitem(kit.VALUES, "vm-app-prod-c2", 33.0)
    monkeypatch.setitem(kit.VALUES, "vm-app-staging-c1", 7.5)
    return kit.VALUES


def test_of_two_objects_of_one_name_the_picked_one_is_read_and_the_model_never_searches(turn, store, ctx, fake_ng,
                                                                                        world, kit, clock, values):
    measure = kit.seed_cpu(store, ctx)
    sentence = "What is the CPU of app-prod today?"
    access(fake_ng, ["vm-app-prod-c2"], response=[PROD_C2])
    same_name(fake_ng, "app-prod", total=2)
    message, model = turn(sentence, [read("o_1", measure), compose(value("o_1", "r_1", measure))],
                          bindings=[pick(sentence, "app-prod", "vm-app-prod-c2")])

    schemas.validate(message, "message")
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["value"]["number"] == 33.0
    obj = store.get_object_ref(ctx, "o_1")
    schemas.validate(obj.to_json(), "object-ref")
    assert (obj.item_id, obj.status, obj.origin.how, obj.origin.phrase, obj.verified_by) == (
        "vm-app-prod-c2", "confirmed", "composer_pick", "app-prod", "access_check")
    assert obj.access_checked_at == clock() and obj.candidates_found == 2
    assert obj.parent == Parent(item_id="cl-dr", name="cluster-dr", kind="cluster")
    assert [one.ref for one in store.object_refs_for_item(ctx, "vm-app-prod-c2")] == ["o_1"]
    # no search by the name: the model read the ref it was handed
    assert "search_objects" not in [name for name, _ in world.sentences]
    assert [one["summary"] for one in picks_of(message)] == [
        "editor pick: app-prod → o_1 (VM, VMware, cluster-dr; NG confirmed)"]
    assert picks_of(message)[0]["refs_out"] == ["o_1"]
    said = state_of(model)
    assert ('Named in this sentence (picked in the editor): o_1 "app-prod" (VM · VMware · cluster-dr). For this '
            "sentence it comes before the Subject line above; the sentence says what to do with it; read nothing "
            "about it on your own and never look it up by name again.") in said
    # the model reads refs and words, never NG's ids
    assert "vm-app-prod-c2" not in json.dumps(model.requests)
    assert "vm-app-prod-c2" not in json.dumps(message["trace"])


def test_a_negation_confirms_both_objects_makes_no_subject_of_them_and_badges_neither(turn, store, ctx, fake_ng,
                                                                                     kit, values):
    measure = kit.seed_cpu(store, ctx)
    sentence = "CPU today, not of app-prod but of app-staging"
    access(fake_ng, ["vm-app-prod-c1", "vm-app-staging-c1"], response=[PROD_C1, STAGING])
    same_name(fake_ng, "app-prod", total=2)
    same_name(fake_ng, "app-staging", total=1)
    message, model = turn(sentence, [read("o_2", measure), compose(value("o_2", "r_1", measure))],
                          bindings=[pick(sentence, "app-prod", "vm-app-prod-c1"),
                                    pick(sentence, "app-staging", "vm-app-staging-c1")])

    held = {one.item_id: one for one in store.list_object_refs(ctx)}
    assert {held[item].status for item in ("vm-app-prod-c1", "vm-app-staging-c1")} == {"confirmed"}
    assert {held[item].origin.how for item in ("vm-app-prod-c1", "vm-app-staging-c1")} == {"composer_pick"}
    said = state_of(model)
    assert ('Named in this sentence (picked in the editor): o_1 "app-prod" (VM · VMware · cluster-a), o_2 '
            '"app-staging" (VM · VMware · cluster-a). For this sentence they come before the Subject line above; '
            "the sentence says what to do with them; read nothing about them on your own and never look them up "
            "by name again.") in said
    # the pick said who, not what: app-prod was not answered about and carries no badge for it
    assert "was found but not answered" not in json.dumps(message)
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 7.5
    assert len(picks_of(message)) == 2


def test_counterexample_the_subject_of_the_turn_is_never_made_from_a_pick(ctx):
    picked = [ObjectRef(ref=f"o_{n}", item_id=item, platform="vmware", kind="vm", name=name, verified_by="access_check",
                        verified_at=1, status="confirmed", candidates_found=1,
                        origin=Origin(turn_seq=1, how="composer_pick", phrase=name))
              for n, (item, name) in enumerate([("vm-app-prod-c1", "app-prod"),
                                                ("vm-app-staging-c1", "app-staging")], start=1)]
    state = working_state([], turn_seq=1, objects=picked)
    assert state.focus.state == "none"
    assert {"o_1", "o_2"} <= state.visible  # the person's own: they stay in front of the model
    clicked = [one.model_copy(update={"origin": Origin(turn_seq=1, how="picked")}) for one in picked]
    assert working_state([], turn_seq=1, objects=clicked).focus.state == "confirmed"


def test_a_ref_the_thread_held_for_the_item_stays_and_takes_the_new_origin(turn, store, ctx, fake_ng, kit, values):
    measure = kit.seed_cpu(store, ctx)
    ref = store.allocate_ref(ctx, "o")
    store.put_object_ref(ctx, ObjectRef(
        ref=ref, item_id="vm-app-prod-c2", platform="vmware", kind="vm", name="app-prod",
        parent=Parent(item_id="cl-dr", name="cluster-dr"), verified_by="search", verified_at=1, status="candidate",
        candidates_found=2, origin=Origin(turn_seq=1, how="named", phrase="app-prod")))
    sentence = "and app-prod today?"
    access(fake_ng, ["vm-app-prod-c2"], response=[PROD_C2])  # no equality search is recorded: none may be made
    message, _model = turn(sentence, [read(ref, measure), compose(value(ref, "r_1", measure))],
                           bindings=[pick(sentence, "app-prod", "vm-app-prod-c2")])
    obj = store.get_object_ref(ctx, ref)
    assert (obj.ref, obj.status, obj.origin.how, obj.candidates_found, obj.verified_by) == (
        ref, "confirmed", "composer_pick", 2, "access_check")
    assert [one.ref for one in store.object_refs_for_item(ctx, "vm-app-prod-c2")] == [ref]
    assert message["claims"][0]["value"]["number"] == 33.0


def test_counterexample_an_ng_that_does_not_say_it_matched_equality_gives_no_count(turn, store, ctx, fake_ng, kit,
                                                                                     values):
    measure = kit.seed_cpu(store, ctx)
    sentence = "What is the CPU of app-prod today?"
    access(fake_ng, ["vm-app-prod-c2"], response=[PROD_C2])
    same_name(fake_ng, "app-prod", total=5, echo=False)  # an older NG matched "contains"
    message, _model = turn(sentence, [read("o_1", measure), compose(value("o_1", "r_1", measure))],
                           bindings=[pick(sentence, "app-prod", "vm-app-prod-c2")])
    assert store.get_object_ref(ctx, "o_1").candidates_found == 1
    assert "same-name count not confirmed by this NG" in [step["summary"] for step in message["trace"]]


def test_the_windows_platform_and_kind_never_decide_and_a_mismatch_goes_to_the_trace(turn, store, ctx, fake_ng, kit,
                                                                                    values):
    measure = kit.seed_cpu(store, ctx)
    sentence = "What is the CPU of app-prod today?"
    access(fake_ng, ["vm-app-prod-c2"], response=[PROD_C2])
    same_name(fake_ng, "app-prod", total=2)
    message, _model = turn(sentence, [read("o_1", measure), compose(value("o_1", "r_1", measure))],
                           bindings=[pick(sentence, "app-prod", "vm-app-prod-c2", platform="hyperv", kind="vm")])
    obj = store.get_object_ref(ctx, "o_1")
    assert (obj.platform, obj.kind) == ("vmware", "vm")
    notes = [step["summary"] for step in message["trace"] if step["kind"] == "check"]
    assert any("the editor said hyperv" in one and "NG says vmware" in one for one in notes)


@pytest.fixture
def fresh(clock, fake_ng, agent_catalog):
    """A store that has never seen the thread, and a runtime over it."""
    store = MemoryStore(clock=clock)
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=agent_catalog,
                      ng_factory=lambda ctx, creds: fake_ng)
    return store, runtime


def _ask(fresh, world, sentence: str, bindings: list[Binding], *, token: str = "turn-1"):
    store, runtime = fresh
    model = ScriptedAdapter([compose()])
    request = ask_request(sentence, credentials=credentials(), turn_token=token, bindings=bindings)
    try:
        return run_turn(request, runtime, adapter_factory=lambda choice: model, registry=world.registry,
                        environ={}), model
    except BindingRefused as exc:
        return exc, model


def test_a_pick_ng_does_not_show_refuses_the_request_before_any_turn_or_thread(fresh, world, fake_ng):
    sentence = "What is the CPU of app-prod today?"
    access(fake_ng, ["vm-app-prod-c2"], error={"status": 403, "kind": "status", "body": "Item not visible"})
    refused, model = _ask(fresh, world, sentence, [pick(sentence, "app-prod", "vm-app-prod-c2")])
    assert isinstance(refused, BindingRefused)
    assert (refused.code, refused.status) == ("binding_not_visible", 400)
    assert refused.detail == {"reason": "not_visible", "bindings": [{"index": 0, "item_id": "vm-app-prod-c2"}]}
    assert "'app-prod'" in refused.message and "vm-app-prod" not in refused.message
    assert "Item not visible" not in refused.message
    store, _runtime = fresh
    assert store.get_thread(chat_context()) is None
    assert model.requests == []


def test_only_the_picks_ng_refuses_are_named_asked_one_by_one_after_the_first_refusal(fresh, world, fake_ng):
    sentence = "compare app-prod with app-staging"
    access(fake_ng, ["vm-app-prod-c1", "vm-app-staging-c1"],
           error={"status": 403, "kind": "status", "body": "Item not visible"})
    access(fake_ng, ["vm-app-prod-c1"], response=[PROD_C1])
    access(fake_ng, ["vm-app-staging-c1"], error={"status": 403, "kind": "status", "body": "Item not visible"})
    refused, _model = _ask(fresh, world, sentence, [pick(sentence, "app-prod", "vm-app-prod-c1"),
                                                    pick(sentence, "app-staging", "vm-app-staging-c1")])
    assert refused.code == "binding_not_visible"
    assert refused.detail["bindings"] == [{"index": 1, "item_id": "vm-app-staging-c1"}]
    asked = [body["uuids"] for method, path, body in fake_ng.requests if path == CONFIGURATION_PATH]
    assert asked == [["vm-app-prod-c1", "vm-app-staging-c1"], ["vm-app-prod-c1"], ["vm-app-staging-c1"]]


def test_a_pick_whose_row_ng_leaves_out_is_not_visible_either(fresh, world, fake_ng):
    sentence = "compare app-prod with app-staging"
    access(fake_ng, ["vm-app-prod-c1", "vm-app-staging-c1"], response=[PROD_C1])
    refused, _model = _ask(fresh, world, sentence, [pick(sentence, "app-prod", "vm-app-prod-c1"),
                                                    pick(sentence, "app-staging", "vm-app-staging-c1")])
    assert refused.code == "binding_not_visible"
    assert refused.detail["bindings"] == [{"index": 1, "item_id": "vm-app-staging-c1"}]
    assert len([one for one in fake_ng.requests if one[1] == CONFIGURATION_PATH]) == 1


@pytest.mark.parametrize("error, code, status", [
    ({"status": None, "kind": "timeout"}, "timeout", 504),
    ({"status": 500, "kind": "status", "body": "boom"}, "ng_error", 502),
])
def test_an_ng_that_does_not_answer_the_check_refuses_with_what_happened(fresh, world, fake_ng, error, code, status):
    sentence = "What is the CPU of app-prod today?"
    access(fake_ng, ["vm-app-prod-c2"], error=error)
    refused, _model = _ask(fresh, world, sentence, [pick(sentence, "app-prod", "vm-app-prod-c2")])
    assert (refused.code, refused.status) == (code, status)
    assert refused.message == "XorMon did not confirm the selected objects. Nothing was sent."
    store, _runtime = fresh
    assert store.get_thread(chat_context()) is None


def test_a_service_without_an_ng_client_refuses_picks(clock, agent_catalog, world):
    store = MemoryStore(clock=clock)
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=agent_catalog, ng_factory=None)
    sentence = "What is the CPU of app-prod today?"
    request = ask_request(sentence, credentials=credentials(), bindings=[pick(sentence, "app-prod", "vm-1")])
    with pytest.raises(BindingRefused) as refused:
        run_turn(request, runtime, registry=world.registry, environ={})
    assert (refused.value.code, refused.value.status) == ("ng_not_configured", 503)


def test_a_binding_that_does_not_match_the_text_is_refused_before_ng_is_asked(fresh, world, fake_ng):
    sentence = "What is the CPU of app-prod today?"
    wrong = Binding.model_validate({"type": "object", "range": {"start": 18, "end": 26}, "text": "app-prod",
                                    "target": {"item_id": "vm-app-prod-c2", "platform": None, "kind": None}})
    refused, _model = _ask(fresh, world, sentence, [wrong])
    assert refused.code == "invalid_binding" and refused.detail["reason"] == "text_mismatch"
    assert fake_ng.requests == []


def test_counterexample_a_sentence_without_picks_asks_ng_nothing_before_the_turn(turn, store, ctx, fake_ng):
    message, _model = turn("hello", [compose({"kind": "value", "result_refs": ["r_1"]})] * 2)
    assert not [one for one in fake_ng.requests if one[1] == CONFIGURATION_PATH]
    assert picks_of(message) == []


def test_the_same_request_again_checks_ng_again_and_keeps_one_ref(fresh, world, fake_ng, clock, kit, values):
    store, runtime = fresh
    sentence = "What is the CPU of app-prod today?"
    access(fake_ng, ["vm-app-prod-c2"], response=[PROD_C2])
    same_name(fake_ng, "app-prod", total=2)
    bindings = [pick(sentence, "app-prod", "vm-app-prod-c2")]
    answers = []
    for _ in range(2):
        model = ScriptedAdapter([compose({"kind": "value", "result_refs": ["r_1"]})] * 2)
        request = ask_request(sentence, credentials=credentials(model=kit.model_config()), turn_token="turn-same",
                              bindings=bindings)
        answers.append(run_turn(request, runtime, adapter_factory=lambda choice, m=model: m,
                                registry=world.registry, environ={}))
    assert answers[0] == answers[1]
    assert len([one for one in fake_ng.requests if one[1] == CONFIGURATION_PATH]) == 2
    assert [one.ref for one in store.object_refs_for_item(chat_context(), "vm-app-prod-c2")] == ["o_1"]
