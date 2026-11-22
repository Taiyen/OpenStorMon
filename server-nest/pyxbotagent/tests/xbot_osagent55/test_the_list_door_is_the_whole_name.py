"""The four OS Agent Server questions of .40, replayed with NG's OS Agent list answering: the name is its 55 rows."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import EVERY_AGENT
from .steps import (REST, SERVERS, badges, compose_over_last, counted, follow, listed, ranking_over_last, scope_sent,
                    send_again, the_whole_list, told, tool_steps, union_of_last_two)


def test_list_as_on_40_the_first_refusal_puts_right_to_every_pair_of_the_list(real_turn, estate):
    estate.agent_list().every_listed_kind()
    _message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unknown_scope_value"}]})),
    ])
    detail = told(model.requests[1])["error"]["detail"]
    assert detail["retry_with"] == {"scope": SERVERS}
    assert detail["also_read"] == REST


def test_list_followed_as_told_counts_every_row_of_the_list(real_turn, estate):
    estate.agent_list().every_listed_kind()
    message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})), *the_whole_list(follow("list_objects"))])
    union = told(model.requests[-1])
    assert union["summary"]["size"] == EVERY_AGENT
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"]
    assert str(EVERY_AGENT) in claim["text"]
    assert not any("not in this answer" in text for text in badges(message))


def test_list_the_exact_40_sequence_says_the_rest_of_the_list_is_left_out(real_turn, estate):
    estate.agent_list().every_listed_kind()
    message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        tool_calls(("list_objects", {"scope": {"kind": "osagent"}})),
        compose_over_last(),
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "osagent"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "none_passed", "result_refs": ["r_1"]}]})),
    ])
    # the read of Solaris's kind takes in every pair of the list, so the first answer is the whole list
    assert told(model.requests[2])["summary"]["by_platform"] == {"solaris": 10, "linux": 36, "as400": 6, "windows": 3}
    assert len(model.requests) == 3
    [text] = counted(message)
    assert text.startswith(f"{EVERY_AGENT} objects")
    left = [text for text in badges(message) if "not in this answer" in text]
    assert left == []


def test_count_as_on_40_the_search_note_names_every_read_of_the_list(real_turn, estate):
    estate.search("OS Agent Server")
    estate.agent_list().every_listed_kind()
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("search_objects", {"query": "OS Agent Server"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}]})),
        send_again(),
    ])
    searched = told(model.requests[1])
    assert searched.get("empty") is None
    note = " ".join(searched["notes"])
    assert "not the name of an object" in note
    assert "scope platforms linux, as400, windows, kind server" in note
    assert "platform solaris, kind cdom" in note and "platform solaris, kind osagent" in note
    assert "No object" not in json.dumps(message["blocks"])


def read_as_searched():
    """One listing for each read the search said the words stand for, sent together."""
    def step(request: dict) -> dict:
        [reading] = told(request)["summary"]["read_as"]
        reads = [{"platforms": reading["platforms"], "kind": reading["kind"]}, *reading.get("also_kinds", [])]
        return tool_calls(*(("list_objects", {"scope": one}) for one in reads))
    return step


def test_count_followed_as_the_search_note_says_counts_every_row_of_the_list(real_turn, estate):
    estate.search("OS Agent Server")
    estate.agent_list().every_listed_kind()
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("search_objects", {"query": "OS Agent Server"})),
        read_as_searched(),
        union_of_last_two(),
        union_of_last_two(first=0),
        compose_over_last(),
    ])
    assert told(model.requests[-1])["summary"]["size"] == EVERY_AGENT
    [text] = counted(message)
    assert str(EVERY_AGENT) in text


def test_kolik_as_on_40_the_class_word_dropped_and_every_row_counted(real_turn, estate):
    estate.agent_list().every_listed_kind()
    message, model = real_turn("Kolik mám OS Agent serverů?", [
        tool_calls(("list_objects", {"scope": {"class": "server", "platform": "osagent", "kind": "server"}})),
        *the_whole_list(follow("list_objects")),
    ])
    refused = told(model.requests[1])["error"]["detail"]
    assert refused["retry_with"] == {"scope": SERVERS}
    assert refused["also_read"] == REST
    assert told(model.requests[-1])["summary"]["size"] == EVERY_AGENT
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"]


def test_kolik_the_exact_40_sequence_reads_the_windows_servers_with_the_rest(real_turn, estate):
    estate.agent_list().every_listed_kind()
    for platform in SERVERS["platforms"]:
        estate.items(platform, "server", class_="virtualization")
    message, model = real_turn("Kolik mám OS Agent serverů?", [
        tool_calls(("list_objects", {"scope": {"class": "server", "platform": "osagent", "kind": "server"}})),
        tool_calls(("list_objects", {"scope": {"class": "serversp", "platform": "osagent", "kind": "server"}})),
        tool_calls(("list_objects", {"scope": {"class": "serversp", "platform": "linux", "kind": "server"}})),
        follow("list_objects"),
        compose_over_last(),
        send_again(),
    ])
    left_out = told(model.requests[3])["error"]["detail"]
    assert left_out["why"] == "family_left_out"
    assert left_out["retry_with"]["scope"]["platforms"] == ["linux", "as400", "windows"]
    # every server of the list is counted with the list's other pairs, so the answer leaves none of it out
    [text] = counted(message)
    assert f"{EVERY_AGENT}" in text and "Windows / Hyper-V Server: 3" in text and "OS Agent (IBM i) Server: 6" in text
    assert "The CDOM objects of Solaris and the OS Agent objects of Solaris are not in this answer." not in \
        badges(message)


TOP_5 = "top 5 OS Agent Servers by CPU usage this week"
CPU_OFFER = {"scope": {"kind": "server", "platform": "linux"}, "query": "cpu"}
CPU_READ = {"subject": {"scope": {"kind": "server", "platform": "linux"}}, "measure_ref": "m_1",
            "period": {"kind": "calendar", "calendar": "this_week"}, "ordering": {"direction": "desc", "limit": 5}}


def test_top_the_exact_40_sequence_is_put_right_to_every_server_of_the_list(real_turn, estate):
    estate.agent_list().every_listed_kind()
    message, model = real_turn(TOP_5, [
        tool_calls(("capabilities", {"scope": {"kind": "osagent_server"}, "query": "cpu"})),
        tool_calls(("capabilities", CPU_OFFER)),
        tool_calls(("capabilities", CPU_OFFER)),
        tool_calls(("read_metrics", CPU_READ)),
        tool_calls(("read_metrics", CPU_READ)),
        ranking_over_last(),
        send_again(),
    ])
    first = told(model.requests[1])["error"]["detail"]
    assert first["retry_with"] == {"scope": SERVERS, "query": "cpu"}
    assert first["also_read"] == REST
    for at in (2, 4):
        left = told(model.requests[at])["error"]["detail"]
        assert left["why"] == "family_left_out"
        assert scope_sent(left["retry_with"]) == {"kind": "server", "platforms": ["linux", "as400", "windows"]}
    [gap] = told(model.requests[6])["error"]["detail"]["errors"]
    assert "Windows / Hyper-V" in gap and "CDOM" in gap and "OS Agent objects of Solaris" in gap
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"]


def test_top_followed_as_told_ranks_every_server_of_the_list_and_says_the_other_pairs(real_turn, estate):
    estate.agent_list().every_listed_kind()
    message, model = real_turn(TOP_5, [
        tool_calls(("capabilities", {"scope": {"kind": "osagent_server"}, "query": "cpu"})),
        follow("capabilities"),
        tool_calls(("read_metrics", {**CPU_READ, "subject": {"scope": SERVERS}})),
        ranking_over_last(),
        send_again(),
    ])
    read = told(model.requests[3])
    assert [(one["platform"], one["status"]) for one in read["coverage"]["platforms"]] == [
        ("linux", "covered"), ("as400", "skipped"), ("windows", "covered")]
    assert {platform for platform, _kind in listed(message)} <= {"linux", "windows"}
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"]
    left = [text for text in badges(message) if "not in this answer" in text]
    assert len(left) == 1 and "CDOM" in left[0] and "OS Agent objects of Solaris" in left[0]
    assert [step["refusal_code"] for step in tool_steps(message, "read_metrics")] == [None]


def offered_first(request: dict, at: int) -> str:
    """The first measure the `at`-th capabilities answer of the turn offered."""
    offers = [json.loads(one["content"]) for one in request["messages"] if one.get("role") == "tool"]
    offers = [one for one in offers if one.get("tool") == "capabilities" and "error" not in one]
    return offers[at]["refs_out"]["measure_refs"][0]["ref"]


def read_over(scope: dict, at: int):
    return lambda request: tool_calls(("read_metrics", {**CPU_READ, "subject": {"scope": scope},
                                                        "measure_ref": offered_first(request, at)}))


def rank_each_read():
    def step(request: dict) -> dict:
        made = [ref for one in request["messages"] if one.get("role") == "tool"
                for ref in [(json.loads(one["content"]).get("refs_out") or {}).get("result_ref")] if ref]
        return tool_calls(("compose_answer", {"claims": [{"kind": "ranking", "result_refs": [ref], "top_n": 5}
                                                         for ref in made[-3:]],
                                              "asked": [{"form": "which", "about": []}]}))
    return step


def follow_with_the_rest():
    """The put-right offer and one offer for each other read the refusal names, sent together."""
    def step(request: dict) -> dict:
        detail = told(request)["error"]["detail"]
        return tool_calls(("capabilities", detail["retry_with"]),
                          *(("capabilities", {"scope": one, "query": "cpu"}) for one in detail["also_read"]))
    return step


def test_top_read_over_every_pair_of_the_list_ranks_each_beside_the_others(real_turn, estate):
    estate.agent_list().every_listed_kind()
    message, _model = real_turn(TOP_5, [
        tool_calls(("capabilities", {"scope": {"kind": "osagent_server"}, "query": "cpu"})),
        follow_with_the_rest(),
        read_over(SERVERS, 0), read_over(REST[0], 1), read_over(REST[1], 2),
        rank_each_read(),
        send_again(),
    ])
    texts = counted(message)
    assert len(texts) == 3 and "of 45" in texts[0] and "of 2" in texts[1] and "of 8" in texts[2]
    assert not any("not in this answer" in text for text in badges(message))
    assert "Objects on OS Agent (IBM i) were not measured: they have no metric of this kind." in badges(message)
