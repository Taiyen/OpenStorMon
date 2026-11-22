"""A measure read over part of a name is not widened by a listing: the answer says, whole, what it leaves out."""

from __future__ import annotations

import logging

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import badges, send_again, told

TRACE = "pyxbotagent.trace"
SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}


def offered(request: dict) -> str:
    return told(request)["refs_out"]["measure_refs"][0]["ref"]


def rank_servers(request: dict) -> dict:
    return tool_calls(("read_metrics", {"subject": {"scope": SERVERS}, "measure_ref": offered(request),
                                        "period": {"kind": "calendar", "calendar": "this_week"},
                                        "ordering": {"direction": "desc", "limit": 5}}))


def rank_last(request: dict) -> dict:
    ref = told(request)["refs_out"]["result_ref"]
    return tool_calls(("compose_answer", {"claims": [{"kind": "ranking", "result_refs": [ref], "top_n": 5}],
                                          "asked": [{"form": "which", "about": []}]}))


def test_a_ranking_of_the_servers_alone_says_the_other_kinds_left_out_in_whole_lines(real_turn, estate, caplog):
    estate.agent_list().every_kind()
    caplog.set_level(logging.INFO, logger=TRACE)
    message, model = real_turn("top 5 OS Agent Servers by CPU usage this week", [
        tool_calls(("capabilities", {"scope": SERVERS, "query": "cpu"})),
        rank_servers,
        rank_last,
        send_again,
    ])
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"]
    left = [text for text in badges(message) if "not in this answer" in text]
    assert len(left) == 1 and "CDOM" in left[0] and "OS Agent objects of Solaris" in left[0]
    checks = [step for step in message["trace"] if step["kind"] == "check"]
    lines = [record.getMessage() for record in caplog.records
             if record.name.startswith(TRACE) and " check " in record.getMessage()]
    assert checks
    for step in checks:
        said = f"check {'ok' if step['ok'] else 'not ok'}"
        assert any(said in line and step["summary"][:200] in line for line in lines), step["summary"]
    [answer_check] = [line for line in lines if "answer check:" in line and "not ok" in line]
    # the whole of what the model was told, not the trace's 300 characters
    assert "combine_selections op union" in answer_check and len(answer_check) > 300
    assert len(model.requests) == 4
