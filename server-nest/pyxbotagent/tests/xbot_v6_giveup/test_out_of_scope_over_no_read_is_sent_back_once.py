"""The .40 turns that said a question is outside what NG answers after reading nothing of what NG records for it,
replayed with a scripted model: the first such draft goes back once with the reading step, the one after it stands."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.review import FIX_MESSAGE
from pyxbotagent.compose.sentences import OUT_OF_SCOPE

from .conftest import STEP, compose, out_of_scope, told_back

DRIVES = {"scope": {"kind": "drive", "platform": "quantumscalar"}, "query": "cleaning"}
APIS = {"scope": {"kind": "api", "platform": "aws"}, "query": "5xx errors"}
NODES = {"kind": "node", "platform": "scalityring"}


def _said(message):
    [claim] = message["claims"]
    return claim


def test_backup_tape_hw_0186_the_map_alone_is_sent_back_once_and_the_answer_after_a_read_stands(ask):
    # turn bc52cce6: about, then compose_answer [{unavailable, unsupported}]
    message, model = ask("which drives need cleaning?", [
        tool_calls(("about", {})), out_of_scope(),
        tool_calls(("capabilities", DRIVES)), out_of_scope()])
    [told] = told_back(model)
    assert STEP in told and FIX_MESSAGE[:60] in told
    assert len(model.requests) == 4
    claim = _said(message)
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"]
    assert shown(OUT_OF_SCOPE) in claim['text']


def test_backup_tape_hw_0186_sent_again_unread_it_stands_in_the_same_words(ask):
    message, model = ask("which drives need cleaning?", [
        tool_calls(("about", {})), out_of_scope(), out_of_scope()])
    assert len(told_back(model)) == 1 and len(model.requests) == 3
    claim = _said(message)
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "unsupported"
    assert claim['text'] == shown(f'I could not answer this question: {OUT_OF_SCOPE}.')


def test_container_cloud_0654_a_follow_up_with_no_read_at_all_is_sent_back_too(ask):
    # turn a1b01c1b: about -> unsupported; its follow-ups composed unsupported with no tool call
    first, model = ask("which api had the most 5xx errors last week?", [
        tool_calls(("about", {})), out_of_scope(),
        tool_calls(("capabilities", APIS)), out_of_scope()])
    assert STEP in told_back(model)[0] and _said(first)["verification"]["passed"]
    second, model = ask("what was its latency over that time?", [
        out_of_scope(), tool_calls(("capabilities", {**APIS, "query": "latency"})), out_of_scope()])
    [told] = told_back(model)
    assert STEP in told and "No result was read in this turn yet" in told
    claim = _said(second)
    assert claim['verification']['passed'] and shown(OUT_OF_SCOPE) in claim['text']


def test_storage_file_object_2241_reads_that_came_back_empty_are_no_read_until_the_draft_names_one(ask):
    # turn fc1526f7: capabilities (no measure with 'backlog'), read_properties (no property), then unsupported
    message, model = ask("is the repair backlog growing?", [
        tool_calls(("capabilities", {"scope": NODES, "query": "repair backlog"})),
        tool_calls(("read_properties", {"subject": {"scope": NODES}})),
        out_of_scope(), out_of_scope("r_1")])
    [told] = told_back(model)
    assert STEP in told
    claim = _said(message)
    assert claim['verification']['passed'] and shown(OUT_OF_SCOPE) in claim['text']


def test_storage_file_object_2241_the_measure_ng_does_not_record_is_said_from_the_offer(ask):
    message, model = ask("is the repair backlog growing?", [
        tool_calls(("capabilities", {"scope": NODES, "query": "repair backlog"})),
        tool_calls(("read_properties", {"subject": {"scope": NODES}})),
        out_of_scope(), compose({"kind": "absence", "result_refs": ["r_1"]})])
    assert len(told_back(model)) == 1
    claim = _said(message)
    assert claim["kind"] == "absence" and claim["verification"]["passed"]
    assert "repair backlog" in claim["text"] and "Scality RING" in claim["text"]



def test_the_send_back_names_change_requested_for_a_request_to_act(ask):
    # 4 Oct (backup-tape-hw-0404 T2/T3, "retry it please"): the send-back now says which reason a request to act takes
    _message, model = ask("which drives need cleaning?", [
        tool_calls(("about", {})), out_of_scope(),
        tool_calls(("capabilities", DRIVES)), out_of_scope()])
    [told] = told_back(model)
    assert STEP in told and "change_requested" in told
