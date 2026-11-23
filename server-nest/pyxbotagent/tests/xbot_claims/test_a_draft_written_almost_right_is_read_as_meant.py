"""A draft written almost right is read as meant before its schema is checked (4 Oct, composer friction): one
property's value drafted as `value` over a property read is that `property`; a row pick sent beside the row is the
row's; a wording hint too long is cut to its room. A ranking over a property read is never turned into anything."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.claims import NOTE_CHARS, _drafted_as_meant
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

IDS = ["vm-1", "vm-2"]


def _put(store, ctx, item_id: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=f"app-{item_id}", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=item_id, from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _memory(fake_ng) -> None:
    fake_ng.add("GET", "exporter/v1/props/vmware/vm", response=[{"property_name": "memory_mb", "label": "Memory"}])
    cell = {"raw": "8192", "value": 8192, "unit": None, "type": "number", "label": "Memory"}
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ["memory_mb"]},
                response=[{"item_id": one, "label": f"app-{one}", "hw_type": "vmware", "subsystem": "vm",
                           "configuration": {"memory_mb": cell}} for one in IDS])


def _read(store, ctx, fake_ng, tctx):
    refs = [_put(store, ctx, one) for one in IDS]
    _memory(fake_ng)
    outcome = REGISTRY.call("read_properties", tctx, store, fake_ng, {"subject": {"object_refs": refs},
                                                                     "properties": ["memory_mb"]})
    assert outcome.ok, outcome.to_json()
    return outcome.answer, refs


def _composed(store, ctx, clock, fake_ng, answer, draft: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_a_value_of_one_property_over_a_property_read_is_that_property(store, ctx, fake_ng, tctx, clock):
    answer, refs = _read(store, ctx, fake_ng, tctx)
    prop = answer.summary["property_refs"][0]["ref"]
    message = _composed(store, ctx, clock, fake_ng, answer, {
        "kind": "value", "result_refs": [answer.refs_out.result_ref], "measure_ref": prop,
        "row": {"object_ref": refs[0]}})
    [claim] = message["claims"]
    assert claim["kind"] == "property" and claim["verification"]["passed"], claim


def test_counterexample_a_ranking_over_a_property_read_is_not_turned_into_another_kind(store, ctx, fake_ng, tctx,
                                                                                        clock):
    answer, _refs = _read(store, ctx, fake_ng, tctx)
    message = _composed(store, ctx, clock, fake_ng, answer, {"kind": "ranking",
                                                             "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    assert not claim["verification"]["passed"]
    assert any(one.startswith("R-SOURCE") for one in claim["verification"]["failed"]), claim


def test_a_pick_beside_the_row_is_the_rows_and_a_long_hint_is_cut(store, ctx, clock, fake_ng):
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog())
    fixed = _drafted_as_meant({"kind": "value", "result_refs": ["r_1"], "pick": "max", "note": "x " * 400}, env)
    assert fixed["row"] == {"pick": "max"} and "pick" not in fixed
    assert len(fixed["note"]) <= NOTE_CHARS
    assert not schemas.errors({**fixed, "result_refs": ["r_1"]}, "claim#/$defs/ClaimDraft")


def test_a_questions_fields_sent_beside_it_are_its_question():
    # 12 Oct (xbot-trained-v1): text, options and why sent beside the question; the schema refused it twice and the
    # turn ended unanswered. Only the shape moves; the question is judged as before.
    from pyxbotagent.agent.loop import COMPOSE_TOOL
    from pyxbotagent.compose.claims import shaped_as_meant

    sent = {"kind": "question", "result_refs": [], "text": "Which one?", "why": "other", "allow_free_text": True,
            "options": [{"label": "Create", "value": "create"}]}
    fixed = shaped_as_meant(sent)
    assert fixed == {"kind": "question", "result_refs": [], "question": {
        "text": "Which one?", "why": "other", "allow_free_text": True,
        "options": [{"label": "Create", "value": "create"}]}}
    ref = f"{schemas.tool_input_ref(COMPOSE_TOOL)}/properties/claims/items"
    assert schemas.errors(sent, ref) and not schemas.errors(fixed, ref)
    # a question object sent as well keeps what it says; any other kind keeps its fields as sent
    assert shaped_as_meant({**sent, "question": {"text": "Kept?"}})["question"]["text"] == "Kept?"
    assert shaped_as_meant({"kind": "value", "result_refs": ["r_1"], "text": "x"}) == {
        "kind": "value", "result_refs": ["r_1"], "text": "x"}
