from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

TODAY = {"kind": "calendar", "calendar": "today"}
MARKER = "ZZMARKER-99-percent"


def _compose_call(*claims: dict[str, Any]):
    return tool_calls(("compose_answer", {"claims": list(claims)}))


def said(message: dict[str, Any]) -> str:
    return " ".join([one["text"] for one in message["claims"]]
                    + [json.dumps(block, ensure_ascii=False) for block in message["blocks"]])


def test_a_turn_whose_drafts_leave_out_subject_and_measure_is_answered(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        # the model names only the result; a second draft with a disagreeing hint fails alone
        _compose_call({"kind": "value", "result_refs": ["r_1"]},
                      {"kind": "value", "result_refs": ["r_1"], "subject": {"selection_ref": "s_9"},
                       "row": {"object_ref": "o_1"}, "measure_ref": "m_9"}),
        # the failed check goes back to the model once; it sends the same drafts again
        _compose_call({"kind": "value", "result_refs": ["r_1"]},
                      {"kind": "value", "result_refs": ["r_1"], "subject": {"selection_ref": "s_9"},
                       "row": {"object_ref": "o_1"}, "measure_ref": "m_9"}),
    ])
    verified = [one for one in message["claims"] if one["verification"]["passed"]]
    assert len(model.requests) == 4 and len(verified) == 1
    assert verified[0]["value"]["number"] == 25.0 and verified[0]["subject"]["object_refs"] == ["o_1"]


def test_what_the_model_sent_never_reaches_the_person_through_a_refusal(turn, store, ctx, kit):
    kit.seed_cpu(store, ctx)
    message, _model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _compose_call({"kind": f"CPU of app01 is {MARKER}", "result_refs": []}),
        _compose_call({"kind": "unavailable", "result_refs": [], "unavailable_reason": "malformed_request"}),
    ])
    assert message["claims"][0]["kind"] == "unavailable"
    assert MARKER not in said(message) and "compose_answer" not in said(message)
