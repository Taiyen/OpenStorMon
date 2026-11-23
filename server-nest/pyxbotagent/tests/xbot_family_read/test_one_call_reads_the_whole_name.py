"""A name that stands for several kinds is read whole by the one listing or count the model asks for."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import EVERY_AGENT, ITEMS, badges, compose_over_last, counted, told, tool_answers

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}
WHOLE = {"server": 45, "osagent": 8, "cdom": 2}
#: the name's own platforms first, then its other platforms of their kind, then its other kinds in NG's list order
BREAKDOWN = ("OS Agent Server: 36", "OS Agent (IBM i) Server: 6", "Windows / Hyper-V Server: 3", "Solaris CDOM: 2",
             "Solaris OS Agent: 8")
WHOLE_READS = [("linux", "server"), ("as400", "server"), ("windows", "server"), ("solaris", "cdom"),
               ("solaris", "osagent")]


def test_count_the_40_sequence_the_first_count_is_the_whole_list(real_turn, estate):
    estate.search("OS Agent Server").agent_list().every_kind()
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("search_objects", {"query": "OS Agent Server"})),
        tool_calls(("list_objects", {"scope": SERVERS, "count_only": True})),
        compose_over_last(),
    ])
    read = told(model.requests[2])
    assert read["summary"]["count"] == EVERY_AGENT
    assert read["summary"]["by_kind"] == WHOLE
    assert any("nothing else to read or combine" in note for note in read["notes"])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"]
    assert claim["text"] == f"{EVERY_AGENT} objects ({', '.join(BREAKDOWN)})."
    assert [block["type"] for block in message["blocks"]] == ["table"]
    assert not any("not in this answer" in text for text in badges(message))
    assert len(model.requests) == 3


def test_count_the_40_sequence_each_later_read_of_a_part_is_the_same_whole(real_turn, estate):
    estate.search("OS Agent Server").agent_list().every_kind()
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("search_objects", {"query": "OS Agent Server"})),
        tool_calls(("list_objects", {"scope": SERVERS, "count_only": True})),
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}, "count_only": True})),
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "cdom"}, "count_only": True})),
        compose_over_last(),
    ])
    assert [one["summary"]["count"] for one in tool_answers(model, "list_objects")] == [EVERY_AGENT] * 3
    assert [one["summary"]["by_kind"] for one in tool_answers(model, "list_objects")] == [WHOLE] * 3
    assert counted(message) and str(EVERY_AGENT) in counted(message)[0]
    assert not any("not in this answer" in text for text in badges(message))


def test_kolik_je_os_agent_serveru_counts_the_whole_list(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("kolik je OS Agent serverů", [
        tool_calls(("list_objects", {"scope": SERVERS, "count_only": True})),
        compose_over_last(),
    ])
    assert told(model.requests[1])["summary"]["by_kind"] == WHOLE
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and str(EVERY_AGENT) in claim["text"]
    assert not any("not in this answer" in text for text in badges(message))


def test_list_them_all_the_listing_is_the_whole_list(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": SERVERS})),
        compose_over_last(),
    ])
    read = told(model.requests[1])
    assert read["summary"]["count"] == EVERY_AGENT and read["page"]["rows_in_selection"] == EVERY_AGENT
    assert estate.items_read() == WHOLE_READS
    assert {(one["platform"], one["kind"]) for one in read["coverage"]["platforms"]} == set(estate.items_read())
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and str(EVERY_AGENT) in claim["text"]


TOP_5 = "top 5 OS Agent Servers by CPU usage this week"


def test_top_the_40_sequence_its_first_listing_is_the_whole_list_the_ranking_needs(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn(TOP_5, [
        tool_calls(("capabilities", {"scope": {"kind": "osagentserver"}, "query": "cpu"})),
        tool_calls(("capabilities", {"scope": {"kind": "osagent", "platform": "solaris"}, "query": "cpu"})),
        tool_calls(("capabilities", {"scope": {"kind": "cdom", "platform": "solaris"}, "query": "cpu"})),
        tool_calls(("capabilities", {"scope": {"kind": "server", "platforms": ["linux", "as400", "windows"]},
                                     "query": "cpu"})),
        tool_calls(("list_objects", {"scope": {"kind": "osagent", "platform": "solaris"}})),
        tool_calls(("list_objects", {"scope": {"kind": "cdom", "platform": "solaris"}})),
        tool_calls(("list_objects", {"scope": {"kind": "server", "platforms": ["linux", "as400", "windows"]}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]},
                                                  {"kind": "count", "result_refs": ["r_2"]},
                                                  {"kind": "count", "result_refs": ["r_3"]}],
                                       "asked": [{"form": "which", "about": ["s_1", "s_2", "s_3"]}]})),
        # the lists show no CPU usage the sentence asks: sent back once, the same drafts again
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]},
                                                  {"kind": "count", "result_refs": ["r_2"]},
                                                  {"kind": "count", "result_refs": ["r_3"]}],
                                       "asked": [{"form": "which", "about": ["s_1", "s_2", "s_3"]}]})),
    ])
    listings = tool_answers(model, "list_objects")
    assert [one["summary"]["by_kind"] for one in listings] == [WHOLE] * 3
    assert all(any("nothing else to read or combine" in note for note in one["notes"]) for one in listings)
    assert len(estate.items_read()) == 3 * len(WHOLE_READS)
    # whichever part a listing starts from, the whole name is said the same way
    texts = counted(message)
    assert len(set(texts)) == 1 and texts[0].startswith(f"{EVERY_AGENT} objects ({', '.join(BREAKDOWN)})")


def test_the_devices_of_one_platform_of_the_name_are_the_whole_list(run, estate):
    estate.agent_list().every_kind().devices("linux", "server")
    estate.ng.add("POST", ITEMS, body={"subject": {"hw_type": "as400"}, "count": True}, response={"count": 8})
    answer = run("devices", {"platform": "linux"}, sentence="list the OS Agent devices").to_json()
    assert answer["summary"]["count"] == EVERY_AGENT and answer["summary"]["by_kind"] == WHOLE
    assert any("nothing else to read or combine" in note for note in answer["notes"])
    assert not answer.get("also_platforms")


def test_counterexample_the_devices_of_another_platform_are_not_widened(run, estate):
    estate.agent_list().every_kind().devices("power", "server")
    answer = run("devices", {"platform": "power"}, sentence="list the IBM Power devices").to_json()
    assert answer["summary"]["count"] == 2
    assert estate.items_read() == [("power", None)]
