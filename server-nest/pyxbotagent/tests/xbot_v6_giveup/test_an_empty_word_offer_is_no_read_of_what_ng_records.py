"""A capabilities offer narrowed by a word that came back empty lists only part of what NG offers for the kind: it
carries the size of the whole offer and the call without the word, and an out-of-scope draft resting on such offers
alone goes back once to read the whole offer. Once the whole offer was read, or the word offer listed everything,
out of scope stands as before."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.sentences import OUT_OF_SCOPE

from .conftest import compose, out_of_scope, told_back, tool_replies

APIS = {"kind": "api", "platform": "aws"}
#: 'request' is on Requests, 'rate' on no measure of the kind: one of its three metrics is offered
RATE = {"scope": APIS, "query": "request rate"}


def _claim(message):
    [claim] = message["claims"]
    return claim


def _capabilities(model, index=0):
    return [one for one in tool_replies(model.requests[-1]) if one.get("tool") == "capabilities"][index]


def test_an_empty_word_offer_carries_the_whole_offer_and_the_call_without_its_word(ask):
    _message, model = ask("what is the request rate of the api gateways?", [
        tool_calls(("capabilities", RATE)), compose({"kind": "absence", "result_refs": ["r_1"]})])
    offer = _capabilities(model)
    assert offer["empty"] is not None
    assert offer["summary"]["offered"] == 1 and offer["summary"]["whole_offer"] == 3
    assert offer["extras"]["next_reads"] == [{"tool": "capabilities", "arguments": {"scope": APIS}}]


def test_counterexample_an_offer_that_lists_every_measure_with_the_word_or_the_whole_offer_carries_no_call(ask):
    _message, model = ask("what is the latency of the api gateways?", [
        tool_calls(("capabilities", {"scope": APIS, "query": "latency"})),
        tool_calls(("capabilities", {"scope": APIS, "query": "backlog"})),
        tool_calls(("capabilities", {"scope": APIS})), out_of_scope()])
    replies = [one for one in tool_replies(model.requests[-1]) if one.get("tool") == "capabilities"]
    matched, nowhere, whole = replies
    assert matched["empty"] is None and "next_reads" not in matched["extras"]
    # a word no measure has lists the whole offer already
    assert nowhere["empty"] is not None and nowhere["summary"]["offered"] == 3
    assert "next_reads" not in nowhere["extras"] and "whole_offer" not in nowhere["summary"]
    assert whole["empty"] is None and "whole_offer" not in whole["summary"]


def test_out_of_scope_over_a_word_offer_goes_back_once_and_stands_after_the_whole_offer(ask):
    message, model = ask("what is the request rate of the api gateways?", [
        tool_calls(("capabilities", RATE)), out_of_scope("r_1"),
        tool_calls(("capabilities", {"scope": APIS})), out_of_scope()])
    [told] = told_back(model)
    said = json.loads(told)["message"]
    assert 'read capabilities without query (capabilities {"scope": {"kind": "api", "platform": "aws"}})' in said
    assert "(1 of 3)" in said
    claim = _claim(message)
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"]
    assert shown(OUT_OF_SCOPE) in claim['text']


def test_the_whole_offer_read_after_the_send_back_answers_from_its_measure(ask):
    # the model reads the whole offer and answers from a metric the word offer did not list
    message, model = ask("what is the request rate of the api gateways?", [
        tool_calls(("capabilities", RATE)), out_of_scope("r_1"),
        tool_calls(("capabilities", {"scope": APIS})),
        tool_calls(("list_objects", {"scope": APIS})),
        compose({"kind": "count", "result_refs": ["r_2"]})])
    assert len(told_back(model)) == 1
    claim = _claim(message)
    assert claim["kind"] == "count" and claim["verification"]["passed"]


def test_counterexample_out_of_scope_after_the_whole_offer_stands_at_once(ask):
    message, model = ask("what is the request rate of the api gateways?", [
        tool_calls(("capabilities", RATE)), tool_calls(("capabilities", {"scope": APIS})), out_of_scope()])
    assert told_back(model) == [] and len(model.requests) == 3
    claim = _claim(message)
    assert claim['verification']['passed'] and shown(OUT_OF_SCOPE) in claim['text']


def test_counterexample_sent_again_over_the_word_offer_it_stands_in_the_same_words(ask):
    message, model = ask("what is the request rate of the api gateways?", [
        tool_calls(("capabilities", RATE)), out_of_scope("r_1"), out_of_scope("r_1")])
    assert len(told_back(model)) == 1 and len(model.requests) == 3
    claim = _claim(message)
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "unsupported"
    assert claim['text'] == shown(f'I could not answer this question: {OUT_OF_SCOPE}.')
