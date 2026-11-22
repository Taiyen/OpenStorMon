"""A read of the name's kind another kind word of the question names is that word's part, never the whole name."""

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
CDOM = {"platform": "solaris", "kind": "cdom"}
WHOLE = {"server": 45, "osagent": 8, "cdom": 2}
WHOLE_SAID = "nothing else to read or combine"
NOT_CDOMS = EVERY_AGENT - 2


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


def _passed_none(message) -> bool:
    return any(claim["kind"] == "none_passed" and claim["verification"]["passed"] for claim in message["claims"])


@pytest.mark.parametrize("sentence", ["which OS Agent servers are CDOMs?", "které OS Agent servery jsou CDOM?"])
def test_which_os_agent_servers_are_cdoms_lists_the_two_cdoms(real_turn, estate, sentence):
    estate.agent_list().every_kind()
    message, model = real_turn(sentence, [
        tool_calls(("list_objects", {"scope": CDOM})),
        compose_over_last(), send_again, send_again,
    ])
    read = told(model.requests[1])
    assert read["summary"]["by_kind"] == {"cdom": 2}
    assert not any(WHOLE_SAID in note or "leaves out" in note for note in read.get("notes") or [])
    assert counted(message) == ["2 Solaris CDOMs."]
    assert not any("not in this answer" in text for text in badges(message))
    assert len(model.requests) == 2


def test_how_many_os_agent_servers_are_cdoms_counts_the_two(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent servers are CDOMs?", [
        tool_calls(("list_objects", {"scope": CDOM, "count_only": True})),
        compose_over_last(), send_again, send_again,
    ])
    assert told(model.requests[1])["summary"]["count"] == 2
    assert counted(message) == ["XorMon counts 2 Solaris CDOMs."]
    assert len(model.requests) == 2


@pytest.mark.parametrize("sentence", ["how many OS Agent servers are not CDOMs?",
                                      "kolik OS Agent serverů nejsou CDOM?"])
def test_not_cdoms_the_subtract_is_the_name_less_its_cdoms(real_turn, estate, sentence):
    estate.agent_list().every_kind()
    message, model = real_turn(sentence, [
        tool_calls(("list_objects", {"scope": SERVERS})),
        tool_calls(("list_objects", {"scope": CDOM})),
        tool_calls(("combine_selections", {"op": "subtract", "a": "s_1", "b": "s_2"})),
        compose_over_last(), send_again, send_again,
    ])
    whole, cdoms = tool_answers(model, "list_objects")
    assert whole["summary"]["by_kind"] == WHOLE and cdoms["summary"]["by_kind"] == {"cdom": 2}
    [left] = tool_answers(model, "combine_selections")
    summary = left["summary"]
    assert (summary["size_a"], summary["size_b"], summary["size"]) == (EVERY_AGENT, 2, NOT_CDOMS)
    assert any(text.startswith(f"{NOT_CDOMS} objects") for text in counted(message))
    assert not _passed_none(message)


def test_counterexample_a_cdom_count_under_the_plain_name_reads_the_whole_name(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("list_objects", {"scope": CDOM, "count_only": True})),
        compose_over_last(),
    ])
    read = told(model.requests[1])
    assert read["summary"]["count"] == EVERY_AGENT and read["summary"]["by_kind"] == WHOLE
    assert counted(message) and counted(message)[0].startswith(f"{EVERY_AGENT} objects")


def test_a_kind_the_name_does_not_stand_for_hides_none_of_it(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent Servers on Solaris have LDOMs?", [
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}, "count_only": True})),
        compose_over_last(), send_again, send_again,
    ])
    assert told(model.requests[1])["summary"]["count"] == 8
    [gap] = told(model.requests[2])["error"]["detail"]["errors"]
    assert "Read it too (scope platform solaris, kind cdom;" in gap and "kind server" not in gap
    assert [text for text in badges(message) if "not in this answer" in text] == [
        "The CDOM objects of Solaris are not in this answer."]


def test_windows_or_cdoms_read_as_windows_alone_is_asked_for_the_cdoms(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent servers run on Windows or are CDOMs?", [
        tool_calls(("list_objects", {"scope": {"platform": "windows", "kind": "server"}, "count_only": True})),
        compose_over_last(), send_again, send_again,
    ])
    read = told(model.requests[1])
    assert read["summary"]["count"] == 3
    [note] = [one for one in read["notes"] if "leaves out" in one]
    assert "leaves out the CDOM (cdom) objects of Solaris: read it as well (scope platform solaris, kind cdom)" in note
    assert [text for text in badges(message) if "not in this answer" in text] == [
        "The CDOM objects of Solaris are not in this answer."]


@pytest.fixture
def asked(at_tool, store, fake_ng, estate):
    """What a sentence says about the scope, read from the estate's names."""
    estate.agent_list().every_kind()

    def read(sentence: str):
        tctx = at_tool(sentence)
        identity.ng_metadata(tctx, fake_ng).all_kinds()
        return identity.AskedScope(tctx, store).ask

    return read


def test_the_cdom_part_is_not_widened_where_cdoms_are_said(asked):
    cdom = [("solaris", "cdom")]
    assert scope_ask.family_whole(cdom, asked("which OS Agent servers are CDOMs?")) is None
    assert scope_ask.family_left_unread(cdom, asked("which OS Agent servers are CDOMs?")) == []
    _word, whole = scope_ask.family_whole(cdom, asked("how many OS Agent Servers are there?"))
    assert len(whole) == 5
    # a read reaching past what the kind word names is still the name's part
    _word, whole = scope_ask.family_whole(SERVERS_GRAINS, asked("how many OS Agent servers are not CDOMs?"))
    assert len(whole) == 5


def test_each_other_word_names_its_own_part_and_a_kind_word_narrows_its_platform(asked):
    [(_word, missing)] = scope_ask.family_left_unread([("windows", "server")],
                                                      asked("how many OS Agent servers are Windows or CDOMs?"))
    assert missing == [{"platform": "solaris", "kind": "cdom"}]
    assert scope_ask.family_left_unread([("solaris", "osagent")],
                                        asked("how many OS Agent servers are Solaris OS Agents?")) == []
    [(_word, missing)] = scope_ask.family_left_unread([("solaris", "osagent")],
                                                      asked("how many OS Agent Servers on Solaris have LDOMs?"))
    assert missing == [{"platform": "solaris", "kind": "cdom"}]


def test_counterexample_the_name_s_own_kind_said_as_a_word_bounds_nothing(asked):
    ask = asked("how many OS Agent servers are there?")
    [word] = [one for one in ask.settled() if one.several()]
    [noun] = [one for one in ask.words if one.as_ == "kind" and one.kind in word.own_kinds]
    # the noun read one way only, as some estates read it
    settled = scope_ask.ScopeAsk(words=(word, dataclasses.replace(noun, word="server")))
    _word, whole = scope_ask.family_whole(SERVERS_GRAINS, settled)
    assert len(whole) == 5
    _word, whole = scope_ask.family_whole([("windows", "server")], settled)
    assert len(whole) == 5
