"""Every check of a turn is one line of the trace log, so a diagnosis reads what the model was told."""

from __future__ import annotations

import logging

from pyxbotagent.adapters.scripted import tool_calls

from .test_xbot_001_replays import compose_over_last, every_os_agent, send_again

TRACE = "pyxbotagent.trace"


def check_lines(caplog) -> list[str]:
    return [record.getMessage() for record in caplog.records if record.name.startswith(TRACE) and " check " in
            record.getMessage()]


def test_every_check_of_the_turn_is_one_line_of_the_trace_log(real_turn, estate, caplog):
    every_os_agent(estate)
    caplog.set_level(logging.INFO, logger=TRACE)
    message, _model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagent"}})),
        compose_over_last(),
        send_again(),
    ])
    checks = [step for step in message["trace"] if step["kind"] == "check"]
    lines = check_lines(caplog)
    # the listing read the whole name, so the turn holds no check step; the checks it ran are lines all the same
    assert not checks and lines
    for step in checks:
        said = f"check {'ok' if step['ok'] else 'not ok'}"
        assert any(said in line and step["summary"][:200] in line for line in lines), step["summary"]
    [answer_check] = [line for line in lines if "answer check:" in line]
    assert answer_check.startswith("turn ") and " check ok: answer check: every part of the question given" in \
        answer_check


def test_a_passed_answer_check_is_a_line_too(real_turn, estate, caplog):
    every_os_agent(estate)
    caplog.set_level(logging.INFO, logger=TRACE)
    real_turn("list the linux servers", [
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "server"}})),
        compose_over_last(),
    ])
    assert any(" check ok: answer check: every part of the question given" in line for line in check_lines(caplog))


def test_what_the_turn_s_own_check_asks_ng_is_kept_with_the_call_it_checked(real_turn, estate, store):
    from .test_one_family_definition import BROCADE, ONE_SIBLING, ports
    from .test_xbot_001_replays import follow

    ports(estate)
    real_turn(BROCADE, [
        tool_calls(("list_objects", {"scope": ONE_SIBLING})),
        follow("list_objects"),
        compose_over_last(),
    ])
    calls = [one for rows in store._tool_calls.values() for one in rows]
    [refused] = [one for one in calls if one.refusal_code == "malformed_request"]
    # the sibling's count was asked before the call ran; it is on the refused call's record
    assert ("POST", "architecture/items") in [(one.method, one.path) for one in refused.ng_calls]


def test_what_a_read_is_told_it_leaves_out_of_a_name_is_a_line_too(real_turn, estate, caplog):
    every_os_agent(estate)
    caplog.set_level(logging.INFO, logger=TRACE)
    real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}})),
        compose_over_last(),
        send_again(),
    ])
    # the listing of Solaris's kind takes in the whole name, so the names check finds nothing left out
    assert not any("names check" in one and " check not ok: " in one for one in check_lines(caplog))


def test_counterexample_a_read_of_the_whole_name_logs_no_names_check_left_out(real_turn, estate, caplog):
    every_os_agent(estate)
    caplog.set_level(logging.INFO, logger=TRACE)
    real_turn("list the linux servers", [
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "server"}})),
        compose_over_last(),
    ])
    assert not any("names check" in line and "not ok" in line for line in check_lines(caplog))
