"""Every turn leaves a compact trace in the service log: a start line (thread, turn, question, model, page), one line
per tool call (its arguments and what came of it) and an end line (time, model rounds, claim and block kinds, rules
fired). No key of the turn and no registered secret is ever written, not even cut in half."""

from __future__ import annotations

import logging

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.ask import PageContext
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.logs import HIDDEN, hide

TODAY = {"kind": "calendar", "calendar": "today"}
REGISTERED = "registered-secret-of-the-trace-test-0042"
NG_KEY = "not-a-real-key-0123456789"
#: An answer the composer asks the model to put right once (nothing refused), so the model answers it twice.
NOT_FOUND = tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                       "unavailable_reason": "not_found"}]}))


def _draft(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def _lines(caplog) -> list[str]:
    return [record.getMessage() for record in caplog.records if record.name == "pyxbotagent.trace"]


def test_a_turn_logs_its_start_each_tool_call_and_its_end(turn, store, ctx, kit, caplog):
    caplog.set_level(logging.INFO, logger="pyxbotagent")
    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": [_draft("o_1", "r_1", measure)]})),
    ], page_context=PageContext(platform="vmware", kind="vm"))
    lines = _lines(caplog)
    tag = f"turn {message['id'][:8]}"
    assert len(lines) == 5 and all(line.startswith(tag) for line in lines)
    start, search, read, compose, end = lines
    assert f"thread={ctx.thread_id}" in start and "seq=1" in start and "page=vmware/vm" in start
    assert 'question="What is the CPU of app01 today?"' in start and "gpt-4.1-2025-04-14 via openai" in start
    assert search.startswith(f'{tag} tool search_objects {{"query":"app01"}} -> ok') and "refs o_1" in search
    assert f'"measure_ref":"{measure}"' in read and "-> ok" in read and "refs r_1" in read
    assert "tool compose_answer" in compose and "draft kinds value" in compose
    assert "3 model round(s), 3 tool call(s), ended composed" in end
    assert "claims value;" in end and "blocks value;" in end and "rules none" in end


def test_a_refused_call_logs_its_code_and_message(turn, store, ctx, world, kit, caplog):
    caplog.set_level(logging.INFO, logger="pyxbotagent")
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = Refusal("no_access", "NG does not show this object to you.")
    turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("tags", {"query": "prod"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "no_access"}]})),
    ])
    lines = _lines(caplog)
    assert any("tool read_metrics" in line and "-> refused no_access" in line
               and "NG does not show this object to you." in line for line in lines)
    # a call the turn itself refused (a tool it does not offer) is logged the same way
    assert any(line.endswith('tool tags {"query":"prod"} -> refused by the turn unknown_tool: \'tags\' is not a tool of this turn.')
               for line in lines)
    assert "rules R-REASON-CODE(no_access)" in lines[-1]


def test_no_key_and_no_registered_secret_reaches_a_trace_line(turn, store, ctx, kit, caplog):
    caplog.set_level(logging.INFO, logger="pyxbotagent")
    hide(REGISTERED)
    long_words = "x" * 280 + NG_KEY  # the key sits where a cut would halve it
    turn(f"find {REGISTERED} and {kit.MODEL_KEY}", [
        tool_calls(("search_objects", {"query": long_words})),
        tool_calls(("search_objects", {"query": f"{REGISTERED} {kit.MODEL_KEY}"})),
        NOT_FOUND, NOT_FOUND,
    ])
    lines = _lines(caplog)
    assert len(lines) == 6
    logged = "\n".join(lines + [caplog.text])
    for secret in (REGISTERED, kit.MODEL_KEY, NG_KEY, NG_KEY[:12]):
        assert secret not in logged
    assert HIDDEN in lines[0] and HIDDEN in lines[1] and HIDDEN in lines[2]


def test_a_long_argument_is_cut_to_one_line(turn, caplog):
    caplog.set_level(logging.INFO, logger="pyxbotagent")
    turn("find the long one", [
        tool_calls(("search_objects", {"query": "word\nword " * 200})),
        NOT_FOUND, NOT_FOUND,
    ])
    search = _lines(caplog)[1]
    assert "\n" not in search and "…" in search and len(search) < 1200
