"""An invalid request declaration must be repaired, rather than erased on retry."""

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from tests.agent.test_nested_asked import ASKED, draft, reads


@pytest.mark.parametrize("retry", [None, [], {"form": "value"}])
def test_conflicting_declaration_cannot_be_repaired_by_omitting_or_emptying_asked(turn, store, ctx, kit, retry):
    measure = kit.seed_cpu(store, ctx)
    conflicting = {"claims": [draft(measure, ASKED),
                               draft(measure, [{"form": "course", "about": ["o_1"]}])], "language": "en"}
    repaired = {"claims": [draft(measure)], "language": "en"}
    if retry is not None:
        repaired["asked"] = retry
    message, model = turn("What is the CPU of app01 today?", reads(measure) + [
        tool_calls(("compose_answer", conflicting)), tool_calls(("compose_answer", repaired))])
    assert len(model.requests) == 4
    refusal = json.loads(model.requests[3]["messages"][-1]["content"])["error"]
    assert refusal["code"] == "malformed_request"
    assert not any(one.get("kind") == "value" and one["verification"]["passed"] for one in message["claims"]), message
    assert any(step.get("refusal_code") == "malformed_request" and "asked:" in step["summary"]
               for step in message["trace"])


@pytest.mark.parametrize("retry", [None, [], {"form": "value"}])
def test_rejected_top_level_declaration_also_requires_a_complete_repair(turn, store, ctx, kit, retry):
    measure = kit.seed_cpu(store, ctx)
    invalid = {"claims": [], "asked": {"form": "value"}, "language": "en"}
    repaired = {"claims": [draft(measure)], "language": "en"}
    if retry is not None:
        repaired["asked"] = retry
    message, model = turn("What is the CPU of app01 today?", reads(measure) + [
        tool_calls(("compose_answer", invalid)), tool_calls(("compose_answer", repaired))])
    assert len(model.requests) == 4
    refusal = json.loads(model.requests[3]["messages"][-1]["content"])["error"]
    assert any(error.startswith("asked:") for error in refusal["detail"]["errors"])
    assert not any(one.get("kind") == "value" and one["verification"]["passed"] for one in message["claims"]), message


def test_unrelated_rejected_call_does_not_create_a_new_asked_requirement(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    invalid = {"claims": [], "language": "en", "unrecognized_argument": True}
    message, model = turn("What is the CPU of app01 today?", reads(measure) + [
        tool_calls(("compose_answer", invalid)),
        tool_calls(("compose_answer", {"claims": [draft(measure)], "language": "en"}))])
    assert len(model.requests) == 4
    assert any(one.get("kind") == "value" and one["verification"]["passed"] for one in message["claims"]), message
