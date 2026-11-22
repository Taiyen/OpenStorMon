"""A draft resting on no read, in a turn whose every read was refused, is said by what refused the reads."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose.base import READS_NOT_MADE, SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.core.errors import NotInUse
from pyxbotagent.tools import identity, relations

SENTENCE = "show me all kubernetes clusters"


def test_a_draft_resting_on_no_read_says_the_refusal_that_stopped_the_reads(turn, world):
    world.registry.tool("list_objects")(identity.list_objects)
    message, adapter = turn(SENTENCE, [
        tool_calls(("list_objects", {"scope": {"kind": "k8s"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": []}]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "none_passed", "result_refs": []}]}))])
    assert not schemas.errors(message, "message")
    # the model was sent back once to read again
    assert len(adapter.requests) == 3
    retried = " ".join(str(one.get("content") or "") for one in adapter.requests[2]["messages"])
    assert "list_objects refused its call (unknown_scope_value)" in retried
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert claim["reason_code"] == "unknown_scope_value"
    assert "was not read" not in claim["text"] and READS_NOT_MADE in claim["text"]
    # the refused word is the model's own, never a fact about the installation
    assert "k8s" not in claim["text"] and claim["text"].endswith("the period you mean.")


def test_a_draft_resting_on_no_read_in_a_turn_nothing_refused_keeps_its_own_words(turn, world):
    world.registry.tool("list_objects")(identity.list_objects)
    message, _ = turn(SENTENCE, [
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": []}]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": []}]}))])
    [claim] = message["claims"]
    assert claim["reason_code"] == "internal_error" and "was not read" in claim["text"]


def test_ng_failing_on_the_only_read_is_said_as_that_with_no_ask_again(turn, world, fake_ng):
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", error={"status": 500, "kind": "status", "body": "boom"})
    message, _ = turn("which tags are there?", [
        tool_calls(("tags", {"op": "list"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": []}]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": []}]}))])
    [claim] = message["claims"]
    assert claim["reason_code"] == "ng_error" and "error of its own" in claim["text"]
    assert "ask again" not in claim["text"]


def test_a_refusal_beside_a_read_that_answered_is_not_why_a_draft_rests_on_nothing(turn, world, fake_ng):
    world.registry.tool("list_objects")(identity.list_objects)
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=[{"tag_id": "t-1", "label": "gold", "category": None}])
    fake_ng.add("GET", "tags/t-1/items", response={"tag_id": "t-1", "label": "gold", "category": None, "items": []})
    message, adapter = turn("which kubernetes clusters are tagged gold?", [
        tool_calls(("list_objects", {"scope": {"kind": "k8s"}})),
        tool_calls(("tags", {"op": "items", "tag": "gold"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": []}]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": []}]}))])
    [claim] = message["claims"]
    assert claim["reason_code"] == "internal_error" and "k8s" not in claim["text"], claim["text"]
    retried = " ".join(str(one.get("content") or "") for one in adapter.requests[3]["messages"])
    assert "refused its call" not in retried and "r_1" in retried


def test_a_refusal_written_for_the_person_is_said_as_written(bench):
    idle = NotInUse("Nothing in the Network area is monitored in this installation.", detail={"class": "network"})
    seen = SeenRefusal.of("about", idle.code, idle.message, detail=idle.detail)
    message = bench.compose({"kind": "absence", "result_refs": []}, refusals=(seen,))
    [claim] = message["claims"]
    assert claim["reason_code"] == "unknown_scope_value" and not claim["verification"]["passed"]
    assert "nothing in the Network area is monitored in this installation." in claim["text"], claim["text"]
