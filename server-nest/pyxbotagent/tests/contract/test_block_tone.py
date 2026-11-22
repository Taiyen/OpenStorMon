from __future__ import annotations

from typing import Any

from pyxbotagent.compose import Composed, Part, blocks_of
from pyxbotagent.compose.display import block_tone, claim_tone
from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.refs import Column, Subject


def subject(*refs: str) -> dict[str, Any]:
    return {"object_refs": list(refs), "selection_ref": None}


def _listing(world, names: list[str]):
    rows = [{"item_id": f"vm-{name}", "name": name, "platform": "vmware", "kind": "vm"} for name in names]
    return world.result("list_objects", rows, args={"scope": {"platform": "vmware", "kind": "vm"}},
                        columns=[Column(key="name", label="Name", kind="text")],
                        empty=EmptyMeaning(statement="No object was returned for this request.",
                                           does_not_mean=["none exist"]) if not names else None,
                        subject=Subject(scope={"platform": "vmware", "kind": "vm"}), rows=len(names))


def _state(world, obj):
    rows = [{"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": "vmware", "kind": "vm",
             "state": "ok", "as_of": world.clock()}]
    return world.result("health", {"rows": rows}, subject=Subject(object_refs=[obj.ref]), rows=1)


def test_each_kind_of_claim_has_its_tone():
    assert claim_tone({"kind": "unavailable"}) == "cannot_answer"
    assert claim_tone({"kind": "absence"}) == "nothing_found"
    assert claim_tone({"kind": "none_passed"}) == "nothing_found"
    assert claim_tone({"kind": "count", "count": 0}) == "nothing_found"
    assert claim_tone({"kind": "question"}) == "question"
    assert claim_tone({"kind": "count", "count": 3}) is None
    for kind in ("value", "ranking", "comparison", "state", "forecast", "recommendation", "property", "existence",
                 "relation", "distribution", "doc_answer"):
        assert claim_tone({"kind": kind}) is None
    assert block_tone("question", []) == "question"
    assert block_tone("text", [{"kind": "unavailable"}, {"kind": "unavailable"}]) == "cannot_answer"
    assert block_tone("text", [{"kind": "unavailable"}, {"kind": "state"}]) is None
    assert block_tone("table", [{"kind": "count", "count": 0}]) is None


def _text(claim_id: str, kind: str, text: str, **fields: Any) -> Part:
    return Part(claim={"id": claim_id, "kind": kind, "text": text, **fields}, block="text", merge=("text",))


def test_a_refusal_after_an_answer_is_a_block_of_its_own():
    parts = [_text("c_1", "recommendation", "Advice for app01: add one vCPU."),
             _text("c_2", "unavailable", "I could not answer this for app02: NG did not answer this read."),
             _text("c_3", "unavailable", "I could not answer this for app03: NG did not answer this read.")]
    blocks = blocks_of(Composed(parts=parts))
    assert [(block["claim_ids"], block["tone"]) for block in blocks] == [(["c_1"], None),
                                                                        (["c_2", "c_3"], "cannot_answer")]
    assert blocks[0]["config"]["markdown"] == "Advice for app01: add one vCPU."
    assert "could not answer" not in blocks[0]["fallback_text"]


def test_a_count_is_told_nothing_found_only_once_it_is_0():
    # the tone is read from the claim as it finally stands, not when its part was made
    part = _text("c_1", "count", "NG lists none of the VMware VM objects now.")
    part.claim["count"] = 0
    after = _text("c_2", "count", "2 objects.", count=2)
    blocks = blocks_of(Composed(parts=[part, after]))
    assert [block["tone"] for block in blocks] == ["nothing_found", None]


def test_two_refusals_share_one_block_with_one_tone(world):
    message = world.compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"},
                            {"kind": "unavailable", "result_refs": [], "unavailable_reason": "change_requested"})
    assert [(block["type"], block["tone"]) for block in message["blocks"]] == [("text", "cannot_answer")]


def test_nothing_found_and_a_question_are_their_own_tones(world):
    empty = _listing(world, [])
    message = world.compose({"kind": "count", "subject": subject(), "result_refs": [empty.ref]},
                            {"kind": "question", "result_refs": [],
                             "question": {"text": "", "why": "missing_period", "allow_free_text": True,
                                          "options": [{"value": "today"}, {"value": "lastDay"}]}})
    assert [block["tone"] for block in message["blocks"]] == ["nothing_found", "question"]
    counted = world.compose({"kind": "count", "subject": subject(), "result_refs": [_listing(world, ["a", "b"]).ref]})
    assert [block["tone"] for block in counted["blocks"]] == [None]


def test_every_ready_block_carries_its_tone(world):
    app = world.obj("app01", "vm-1")
    message = world.compose({"kind": "state", "subject": subject(app.ref), "result_refs": [_state(world, app).ref],
                             "row": {"object_ref": app.ref}})
    assert all("tone" in block for block in message["blocks"])
