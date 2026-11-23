"""Names close to one nothing wears are asked about after the absence, even when there is only one; they are never
decided for the person, never read as the name asked, and every refusal about them says the person's own words."""

from __future__ import annotations

from typing import Any

from pyxbotagent.agent.loop import TurnBinding
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.questions import decide_single
from pyxbotagent.core import schemas
from pyxbotagent.core.errors import Refusal
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import state  # noqa: F401 - registers the advisor
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.testing.ng_rows import search_parents


def _row(item_id: str, label: str, platform: str, kind: str, *, parent: str | None = None,
         parent_id: str | None = None) -> dict[str, Any]:
    return {"item_id": item_id, "label": label, "hw_type": platform, "class": "storage", "subsystem": kind,
            **search_parents(parent, parent_id, kind="device" if parent_id else None)}


COMPELLENT01 = _row("cmp-1", "compellent01", "compellent", "device")
SWITCHES = [_row("sw-a", "Switch01", "fortiswitch", "switch", parent="FgT1", parent_id="fgt-1"),
            _row("sw-b", "Switch01", "fortiswitch", "switch", parent="FgT1x", parent_id="fgt-1x")]


def _answer(rows: list[dict[str, Any]]) -> dict[str, Any]:
    return {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0, "total": len(rows)},
            "items": rows}


def _nothing_but_close(fake_ng, query: str, *rows: dict[str, Any]) -> None:
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                response=_answer([]))
    for part in identity.near_pieces(query):
        fake_ng.add("GET", "architecture/search",
                    params={"search": part, "name_op": "contains", "limit": identity.SEARCH_READ},
                    response=_answer([row for row in rows if part in row["label"].casefold()]))


def _search(store, ctx, clock, fake_ng, query: str, sentence: str):
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("search_objects", tctx, store, fake_ng, {"query": query})
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _env(store, ctx, clock, fake_ng, *fresh: str) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results=set(fresh))


def _message(env: ComposeEnv, *drafts: dict[str, Any]) -> dict[str, Any]:
    message = build_message(compose_answer(list(drafts), env), thread_id=env.ctx.thread_id, turn_seq=1,
                            created_at=env.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _absence(result_ref: str) -> dict[str, Any]:
    return {"kind": "absence", "result_refs": [result_ref]}


def test_an_absence_offers_the_one_close_name_as_a_question_and_decides_nothing(store, ctx, clock, fake_ng):
    _nothing_but_close(fake_ng, "compelent01", COMPELLENT01)
    answer = _search(store, ctx, clock, fake_ng, "compelent01", "What is compelent01?")
    [offered] = answer.refs_out.object_refs
    message = _message(_env(store, ctx, clock, fake_ng, answer.refs_out.result_ref),
                       _absence(answer.refs_out.result_ref))
    absence, question = message["claims"]
    assert absence["text"] == 'No object named "compelent01" was found in this installation.'
    assert question["kind"] == "question" and question["why"] == "near_name"
    assert question["question"] == "Did you mean compellent01 (compellent)?"
    assert [option["object_ref"] for option in question["options"]] == [offered.ref]
    assert question["options"][0]["label"].startswith("compellent01")
    assert store.get_object_ref(ctx, offered.ref).status == "candidate"


def test_several_close_names_are_one_question_under_the_absence(store, ctx, clock, fake_ng):
    _nothing_but_close(fake_ng, "Switch02", *SWITCHES)
    answer = _search(store, ctx, clock, fake_ng, "Switch02", "Jaký je stav Switch02?")
    message = _message(_env(store, ctx, clock, fake_ng, answer.refs_out.result_ref),
                       _absence(answer.refs_out.result_ref))
    absence, question = message["claims"]
    assert absence["text"] == 'No object named "Switch02" was found in this installation.'
    assert question["why"] == "near_name" and len(question["options"]) == 2
    # told apart by where each sits
    assert len({option["label"] for option in question["options"]}) == 2


def test_a_draft_about_the_close_name_asks_instead_and_never_decides_it(store, ctx, clock, fake_ng):
    _nothing_but_close(fake_ng, "compelent01", COMPELLENT01)
    answer = _search(store, ctx, clock, fake_ng, "compelent01", "What is compelent01?")
    [offered] = answer.refs_out.object_refs
    env = _env(store, ctx, clock, fake_ng, answer.refs_out.result_ref)
    held = store.get_object_ref(ctx, offered.ref)
    checks: list[str] = []
    assert decide_single(env, [held], checks) is None and checks
    # a claim about it becomes the question, which says first what nothing is named
    message = _message(env, {"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                             "subject": {"object_refs": [offered.ref], "selection_ref": None}})
    [question] = message["claims"]
    assert question["why"] == "near_name" and len(question["options"]) == 1
    assert question["question"] == 'No object is named "compelent01". Did you mean compellent01 (compellent)?'
    assert store.get_object_ref(ctx, offered.ref).status == "candidate"


def test_a_question_the_model_drafts_over_the_close_name_is_asked_with_its_one_option(store, ctx, clock, fake_ng):
    _nothing_but_close(fake_ng, "compelent01", COMPELLENT01)
    answer = _search(store, ctx, clock, fake_ng, "compelent01", "What is compelent01?")
    [offered] = answer.refs_out.object_refs
    message = _message(_env(store, ctx, clock, fake_ng),
                       {"kind": "question", "result_refs": [], "question": {
                           "text": "", "why": "ambiguous_object", "allow_free_text": True,
                           "options": [{"object_ref": offered.ref}]}})
    [question] = message["claims"]
    assert question["kind"] == "question" and question["why"] == "near_name"
    assert store.get_object_ref(ctx, offered.ref).status == "candidate"


def _refused(binding: TurnBinding, name: str, args: dict[str, Any], store, tctx) -> Refusal:
    try:
        binding.check(name, args, store=store, tctx=tctx, made_now=set())
    except Refusal as exc:
        return exc
    raise AssertionError(f"{name} was not refused")


def test_nothing_is_read_about_a_close_name_and_the_refusal_says_so(store, ctx, clock, fake_ng):
    _nothing_but_close(fake_ng, "compelent01", COMPELLENT01)
    answer = _search(store, ctx, clock, fake_ng, "compelent01", "What is compelent01?")
    [offered] = answer.refs_out.object_refs
    tctx = tool_ctx(call=ctx, sentence="What is compelent01?", catalog=StaticCatalog(), clock=clock)
    refused = _refused(TurnBinding("What is compelent01?", None, turn_seq=1), "health",
                       {"subject": {"object_ref": offered.ref}}, store, tctx)
    assert refused.code == "ambiguous_subject"
    assert refused.message == ('No object is named "compelent01"; compellent01 has a name close to it, and whether '
                               "it is the one meant has not been confirmed, so nothing was read about it.")


def test_objects_the_words_only_matched_are_refused_in_the_persons_words(store, ctx, clock, fake_ng):
    rows = [COMPELLENT01, _row("cmp-2", "compellent02-sp", "compellent", "device")]
    fake_ng.add("GET", "architecture/search", params={"search": "compellent", "limit": identity.SEARCH_READ},
                response=_answer(rows))
    sentence = "Is the compellent oversized?"
    answer = _search(store, ctx, clock, fake_ng, "compellent", sentence)
    refs = [one.ref for one in answer.refs_out.object_refs]
    assert len(refs) == 2 and all(one.status == "candidate" for one in answer.refs_out.object_refs)
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
    refused = _refused(TurnBinding(sentence, None, turn_seq=1), "health", {"subject": {"object_refs": refs}},
                       store, tctx)
    # the person said "compellent", which is no object's name
    assert refused.message == ('More than one object matches "compellent", and which one is meant has not been '
                               "chosen yet, so nothing was read about any of them.")


def test_the_advisor_refuses_vms_the_words_only_matched_in_the_persons_words(store, ctx, clock, fake_ng):
    rows = [{"item_id": f"vm-{n}", "label": f"web0{n}", "hw_type": "vmware", "class": "virtualization",
             "subsystem": "vm"} for n in (1, 2)]
    fake_ng.add("GET", "architecture/search", params={"search": "web", "limit": identity.SEARCH_READ},
                response=_answer(rows))
    sentence = "Is the web VM oversized?"
    refs = [one.ref for one in _search(store, ctx, clock, fake_ng, "web", sentence).refs_out.object_refs]
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
    advised = REGISTRY.call("advisor", tctx, store, fake_ng, {"subject": {"object_refs": refs}})
    assert advised.refusal_code == "ambiguous_subject"
    assert advised.refusal.message == ('More than one object matches "web", and which one is meant has not been '
                                       "chosen yet, so NG's advisor was not asked.")


def test_the_same_name_wording_stays_for_objects_wearing_the_name(store, ctx, clock):
    from pyxbotagent.core.refs import ObjectRef, Origin
    from pyxbotagent.testing import SAMPLE_NOW_MS

    held = [ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=f"vm-{n}", platform="vmware", kind="vm",
                      name="app01", verified_by="search", verified_at=SAMPLE_NOW_MS, status="candidate",
                      candidates_found=2, origin=Origin(turn_seq=1, how="named", phrase="app01")) for n in (1, 2)]
    assert identity.waiting_said(held, "nothing was read about {them}") == (
        "More than one object wears the name app01, and which one is meant has not been chosen yet, so nothing was "
        "read about any of them.")


def test_an_answer_that_already_asks_says_the_close_names_in_the_absence(store, ctx, clock, fake_ng):
    _nothing_but_close(fake_ng, "Switch02", *SWITCHES)
    answer = _search(store, ctx, clock, fake_ng, "Switch02", "How was Switch02 doing?")
    message = _message(_env(store, ctx, clock, fake_ng, answer.refs_out.result_ref),
                       {"kind": "question", "result_refs": [], "question": {
                           "text": "", "why": "missing_period", "allow_free_text": True,
                           "options": [{"value": "today"}, {"value": "yesterday"}]}},
                       _absence(answer.refs_out.result_ref))
    question, absence = message["claims"]
    assert question["why"] == "missing_period"
    assert absence["text"].startswith('No object named "Switch02" was found in this installation. ')
    assert "Similar names (not confirmed)" in absence["text"]
    assert "Switch01" in absence["text"] and "FgT1" in absence["text"] and "FgT1x" in absence["text"]


def test_a_zero_count_over_the_real_search_offers_its_existing_candidate(store, ctx, clock, fake_ng):
    _nothing_but_close(fake_ng, "compelent01", COMPELLENT01)
    answer = _search(store, ctx, clock, fake_ng, "compelent01", "What is compelent01?")
    message = _message(_env(store, ctx, clock, fake_ng, answer.refs_out.result_ref),
                       {"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    counted, question = message["claims"]
    assert counted["kind"] == "count" and counted["count"] == 0 and counted["verification"]["passed"]
    assert question["why"] == "near_name" and len(question["options"]) == 1
    assert question["options"][0]["object_ref"] == answer.refs_out.object_refs[0].ref
    assert store.get_object_ref(ctx, answer.refs_out.object_refs[0].ref).status == "candidate"
