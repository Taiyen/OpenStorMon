"""The loop's names check takes a listing of a name's whole list as the whole name, so it asks for nothing more."""

from __future__ import annotations

import logging

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import EVERY_AGENT, compose_over_last, told, tool_answers

TRACE = "pyxbotagent.trace"
SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}


def names_checks(caplog) -> list[str]:
    return [record.getMessage() for record in caplog.records
            if record.name.startswith(TRACE) and "names check" in record.getMessage()]


def test_count_the_40_sequence_the_names_check_asks_for_nothing_more(real_turn, estate, caplog):
    estate.search("OS Agent Server").agent_list().every_kind()
    caplog.set_level(logging.INFO, logger=TRACE)
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("search_objects", {"query": "OS Agent Server"})),
        tool_calls(("list_objects", {"scope": SERVERS, "count_only": True})),
        compose_over_last(),
    ])
    read = told(model.requests[2])
    assert read["summary"]["count"] == EVERY_AGENT
    assert not any("leaves out" in note or "combine_selections" in note for note in read["notes"])
    assert not any(" check not ok: list_objects names check" in line for line in names_checks(caplog))
    assert len(model.requests) == 3


def test_each_part_of_the_name_read_first_leaves_nothing_for_the_names_check(real_turn, estate, caplog):
    estate.agent_list().every_kind()
    caplog.set_level(logging.INFO, logger=TRACE)
    _message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "cdom"}})),
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}})),
        compose_over_last(),
    ])
    assert all(not any("leaves out" in note for note in one["notes"])
               for one in tool_answers(model, "list_objects"))
    assert not any("not ok" in line for line in names_checks(caplog))


def test_counterexample_a_ranking_of_part_of_the_name_is_still_told_the_rest(real_turn, estate, caplog):
    estate.agent_list().every_kind()
    caplog.set_level(logging.INFO, logger=TRACE)
    _message, model = real_turn("top 5 OS Agent Servers by CPU usage this week", [
        tool_calls(("capabilities", {"scope": SERVERS, "query": "cpu"})),
        compose_over_last("unavailable"),
    ])
    assert any(" check not ok: capabilities names check" in line and "platform solaris, kind cdom" in line
               for line in names_checks(caplog))
