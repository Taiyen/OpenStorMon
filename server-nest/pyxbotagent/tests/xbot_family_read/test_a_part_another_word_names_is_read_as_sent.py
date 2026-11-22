"""A read of what another platform word of the question names is that word's part of the name, never the whole name."""

from __future__ import annotations

import dataclasses

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import scope_ask
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity

from .conftest import EVERY_AGENT, badges, compose_over_last, counted, send_again, told, tool_answers

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}
SERVERS_GRAINS = [("linux", "server"), ("as400", "server"), ("windows", "server")]
WINDOWS = {"platform": "windows", "kind": "server"}
WHOLE = {"server": 45, "osagent": 8, "cdom": 2}
WHOLE_SAID = "nothing else to read or combine"
NOT_WINDOWS = EVERY_AGENT - 3


@pytest.fixture(autouse=True)
def no_configuration(fake_ng):
    """XorMon's configuration door, which the answer over a combined set asks, holds nothing for these objects."""
    play = fake_ng._play

    def answer(method, path, payload):
        if method == "POST" and normalize_path(path) == "exporter/configuration":
            fake_ng.requests.append((method, normalize_path(path), payload))
            return {}
        return play(method, path, payload)

    fake_ng._play = answer


def test_not_windows_servers_the_40_subtract_sequence_is_the_name_less_its_windows_part(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent servers are not Windows servers?", [
        tool_calls(("list_objects", {"scope": SERVERS})),
        tool_calls(("list_objects", {"scope": WINDOWS})),
        tool_calls(("combine_selections", {"op": "subtract", "a": "s_1", "b": "s_2"})),
        compose_over_last(), send_again, send_again,
    ])
    whole, windows = tool_answers(model, "list_objects")
    assert whole["summary"]["by_kind"] == WHOLE
    assert windows["summary"]["by_kind"] == {"server": 3}
    assert not any(WHOLE_SAID in note for note in windows["notes"])
    [left] = tool_answers(model, "combine_selections")
    assert left["summary"]["size"] == NOT_WINDOWS
    assert any(text.startswith(f"{NOT_WINDOWS} objects") for text in counted(message))
    assert not any(claim["kind"] == "none_passed" and claim["verification"]["passed"] for claim in message["claims"])


def test_which_windows_servers_are_os_agent_servers_the_intersect_is_the_windows_part(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("which Windows servers are OS Agent servers?", [
        tool_calls(("list_objects", {"scope": WINDOWS})),
        tool_calls(("list_objects", {"scope": SERVERS})),
        tool_calls(("combine_selections", {"op": "intersect", "a": "s_1", "b": "s_2"})),
        compose_over_last(), send_again, send_again,
    ])
    windows, whole = tool_answers(model, "list_objects")
    assert windows["summary"]["by_kind"] == {"server": 3} and whole["summary"]["by_kind"] == WHOLE
    [both] = tool_answers(model, "combine_selections")
    assert both["summary"]["size"] == 3
    assert counted(message) == ["3 Windows / Hyper-V Servers."]


def test_os_agent_servers_on_windows_count_the_windows_part_and_nothing_is_asked_for_beside_it(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent Servers run on Windows?", [
        tool_calls(("list_objects", {"scope": WINDOWS, "count_only": True})),
        compose_over_last(), send_again,
    ])
    read = told(model.requests[1])
    assert read["summary"]["count"] == 3
    assert not any(WHOLE_SAID in note or "leaves out" in note for note in read["notes"])
    assert counted(message) == ["XorMon counts 3 Windows / Hyper-V Servers."]
    assert not any("not in this answer" in text for text in badges(message))
    assert len(model.requests) == 2


def test_counterexample_the_same_windows_count_without_a_windows_word_reads_the_whole_name(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("list_objects", {"scope": WINDOWS, "count_only": True})),
        compose_over_last(),
    ])
    read = told(model.requests[1])
    assert read["summary"]["count"] == EVERY_AGENT and read["summary"]["by_kind"] == WHOLE
    assert any(WHOLE_SAID in note for note in read["notes"])
    assert counted(message) and counted(message)[0].startswith(f"{EVERY_AGENT} objects")


def test_linux_os_agent_servers_count_the_linux_part_without_a_refusal(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many Linux OS Agent servers are there?", [
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "server"}, "count_only": True})),
        compose_over_last(), send_again,
    ])
    read = told(model.requests[1])
    assert "error" not in read and read["summary"]["count"] == 36
    assert counted(message) == ["XorMon counts 36 OS Agent Servers."]


def test_os_agent_servers_on_solaris_are_told_only_the_rest_of_the_name_on_solaris(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent Servers are there on Solaris?", [
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}, "count_only": True})),
        compose_over_last(), send_again, send_again,
    ])
    read = told(model.requests[1])
    assert read["summary"]["count"] == 8
    [note] = [one for one in read["notes"] if "leaves out" in one]
    assert "leaves out the CDOM (cdom) objects of Solaris: read it as well (scope platform solaris, kind cdom)" in note
    put_right = told(model.requests[2])["error"]["message"]
    assert "they leave out the CDOM objects of Solaris. Read it too (scope platform solaris, kind cdom;" in put_right
    assert "The CDOM objects of Solaris are not in this answer." in badges(message)


def test_solaris_cdoms_named_by_their_kind_leave_nothing_of_the_name_out(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("which OS Agent servers are Solaris CDOMs?", [
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "cdom"}})),
        compose_over_last(), send_again,
    ])
    read = told(model.requests[1])
    assert read["summary"]["by_kind"] == {"cdom": 2}
    assert not any("leaves out" in note for note in read["notes"])
    assert counted(message) == ["2 Solaris CDOMs."]
    assert not any("not in this answer" in text for text in badges(message))
    assert len(model.requests) == 2


def test_not_solaris_os_agents_the_subtract_takes_away_only_the_solaris_os_agents(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("list the OS Agent servers that are not Solaris OS Agents", [
        tool_calls(("list_objects", {"scope": SERVERS})),
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}})),
        tool_calls(("combine_selections", {"op": "subtract", "a": "s_1", "b": "s_2"})),
        compose_over_last(), send_again,
    ])
    whole, solaris = tool_answers(model, "list_objects")
    assert whole["summary"]["by_kind"] == WHOLE and solaris["summary"]["by_kind"] == {"osagent": 8}
    [left] = tool_answers(model, "combine_selections")
    assert left["summary"]["size"] == EVERY_AGENT - 8
    assert any(text.startswith(f"{EVERY_AGENT - 8} objects") for text in counted(message))


@pytest.fixture
def asked(at_tool, store, fake_ng, estate):
    """What a sentence says about the scope, read from the estate's names."""
    estate.agent_list().every_kind()

    def read(sentence: str):
        tctx = at_tool(sentence)
        identity.ng_metadata(tctx, fake_ng).all_kinds()
        return identity.AskedScope(tctx, store).ask

    return read


def test_the_windows_part_is_not_widened_where_windows_is_said(asked):
    windows = [("windows", "server")]
    assert scope_ask.family_whole(windows, asked("how many OS Agent Servers run on Windows?")) is None
    _word, whole = scope_ask.family_whole(windows, asked("how many OS Agent Servers are there?"))
    assert len(whole) == 5
    # a read reaching past what the other word names is still the name's part
    _word, whole = scope_ask.family_whole(SERVERS_GRAINS, asked("how many OS Agent servers are not Windows servers?"))
    assert len(whole) == 5


def test_the_rest_of_the_name_left_out_is_only_what_the_other_words_name(asked):
    solaris, cdom = [("solaris", "osagent")], [("solaris", "cdom")]
    [(_word, missing)] = scope_ask.family_left_unread(solaris, asked("how many OS Agent Servers are there on Solaris?"))
    assert missing == [{"platform": "solaris", "kind": "cdom"}]
    assert scope_ask.family_left_unread(cdom, asked("which OS Agent servers are Solaris CDOMs?")) == []
    [(_word, missing)] = scope_ask.family_left_unread(solaris, asked("how many OS Agent Servers are there?"))
    assert {"platform": "solaris", "kind": "cdom"} in missing and len(missing) > 1


def test_a_platform_the_other_word_names_is_left_out_of_nothing(asked):
    linux = {"platform": "linux", "kind": "server"}
    assert scope_ask.family_left_out(linux, asked("how many Linux OS Agent servers are there?"), {"as400"}) == []
    plain = asked("how many OS Agent servers are there?")
    assert scope_ask.family_left_out(linux, plain, {"as400"}) == ["as400", "windows"]


def test_counterexample_the_name_said_twice_is_not_another_word_that_holds_the_part(asked):
    [word] = [one for one in asked("how many OS Agent Servers are there?").settled() if one.several()]
    twice = scope_ask.ScopeAsk(words=(word, dataclasses.replace(word, word="os-agent")))
    _word, whole = scope_ask.family_whole([("linux", "server"), ("as400", "server")], twice)
    assert len(whole) == 5
