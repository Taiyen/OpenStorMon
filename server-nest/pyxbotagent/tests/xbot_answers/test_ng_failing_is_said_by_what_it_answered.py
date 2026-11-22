"""list-3 and alert-3: NG failing on a read is said by what it answered. A 4xx turned down the read as the assistant
asked it (the assistant's own slip, never NG's fault), a 5xx is an error inside NG, and only a read NG never answered
is 'NG did not answer'. Every name and path is made up."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import model_ended_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core.errors import NgError

NOBODY = {"object_refs": [], "selection_ref": None}


def _seen(tool: str, error: NgError) -> SeenRefusal:
    refusal = error.refusal()
    return SeenRefusal.of(tool, refusal.code, refusal.message, detail=refusal.detail)


@pytest.mark.parametrize("tool, path", [("list_objects", "architecture/items"), ("data_status", "data_status")])
@pytest.mark.parametrize("status, said", [
    (400, "I asked NG for it in a form NG does not accept"),
    (422, "I asked NG for it in a form NG does not accept"),
    (500, "NG ran into an error of its own while answering"),
])
def test_an_answered_failure_says_whose_it_was(bench, tool, path, status, said):
    bench.refusals = [_seen(tool, NgError(status, path, "status", "property state does not exist"))]
    message, _ = bench.compose({"kind": "unavailable", "unavailable_reason": "ng_error", "result_refs": [],
                                "subject": NOBODY})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["reason_code"] == "ng_error"
    assert claim['text'] == shown(f'I could not answer this question: {said}.')
    assert "did not answer" not in claim["text"]
    # NG's own words and the door stay out of the sentence
    assert "state does not exist" not in claim["text"] and path not in claim["text"]


@pytest.mark.parametrize("tool", ["list_objects", "data_status"])
def test_counterexample_a_read_ng_never_answered_is_still_said_so(bench, tool):
    bench.refusals = [_seen(tool, NgError(None, "architecture/items", "connection"))]
    message, _ = bench.compose({"kind": "unavailable", "unavailable_reason": "ng_error", "result_refs": [],
                                "subject": NOBODY})
    assert message["claims"][0]["text"] == "I could not answer this question: XorMon did not answer this read."


@pytest.mark.parametrize("status, said", [(400, "form NG does not accept"), (503, "error of its own")])
def test_a_turn_that_ended_says_what_ng_answered(bench, status, said):
    bench.refusals = [_seen("data_status", NgError(status, "data_status", "status", "Cannot convert undefined"))]
    composed = model_ended_answer(bench.env(), "malformed_request", "the model's drafts never fit")
    [part] = composed.parts
    assert said in part.claim["text"] and "Cannot convert" not in part.claim["text"]
