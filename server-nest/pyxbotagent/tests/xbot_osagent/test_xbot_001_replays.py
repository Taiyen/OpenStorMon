"""The four OS Agent Server questions replayed call for call as gpt-4.1 made them on .40."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

PLATFORMS_PART = {"platforms": ["linux", "as400"], "kind": "server"}
SOLARIS_PART = {"platform": "solaris", "kind": "osagent"}
#: linux 4 + as400 2 + solaris osagent 3 in the stand-in estate
EVERY_OS_AGENT = 9


def told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def follow(tool: str):
    """A model step that sends the call the last refusal put right; with none put right the test fails."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        said = told(request)
        retry = (said.get("error") or {}).get("detail", {}).get("retry_with")
        assert retry is not None, f"the refusal put nothing right: {json.dumps(said)[:600]}"
        return tool_calls((tool, retry))
    return step


def union_of_last_two():
    """combine_selections over the sets the two latest reads made."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        made = [ref for one in request["messages"] if one.get("role") == "tool"
                for ref in [(_json(one["content"]).get("refs_out") or {}).get("selection_ref")] if ref]
        assert len(made) >= 2, f"two sets were not made: {made}"
        return tool_calls(("combine_selections", {"op": "union", "a": made[-2], "b": made[-1]}))
    return step


def compose_over_last(kind: str = "count"):
    def step(request: dict[str, Any]) -> dict[str, Any]:
        ref = (told(request).get("refs_out") or {}).get("result_ref")
        assert ref, f"the last call made no result: {json.dumps(told(request))[:600]}"
        return tool_calls(("compose_answer", {"claims": [{"kind": kind, "result_refs": [ref]}],
                                              "asked": [{"form": "which", "about": []}]}))
    return step


def send_again():
    """The model sends the drafts it sent before, putting nothing right."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        last = next(one for one in reversed(request["messages"]) if one.get("role") == "assistant"
                    and any(call.get("name") == "compose_answer" for call in one.get("tool_calls") or []))
        call = next(one for one in last["tool_calls"] if one.get("name") == "compose_answer")
        arguments = call.get("arguments")
        return tool_calls(("compose_answer", json.loads(arguments) if isinstance(arguments, str) else arguments))
    return step


def _json(text: str) -> dict[str, Any]:
    try:
        return json.loads(text)
    except ValueError:
        return {}


def listed(message: dict[str, Any]) -> list[tuple[str, str]]:
    rows = [row for block in message["blocks"] if block["type"] == "table"
            for row in block["config"].get("rows_inline") or []]
    return [tuple(row[0]["item_id"].split("-")[:2]) for row in rows]


def badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


def tool_steps(message: dict[str, Any], tool: str) -> list[dict[str, Any]]:
    return [step for step in message["trace"] if step.get("tool") == tool and step.get("kind") == "tool"]


def every_os_agent(estate) -> None:
    for platform in ("linux", "as400"):
        estate.items(platform, "server")
    estate.items("solaris", "osagent")
    estate.items(None, "osagent")


def test_list_as_on_40_the_first_refusal_offers_every_reading_of_the_name(real_turn, estate):
    every_os_agent(estate)
    _message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unknown_scope_value"}]})),
    ])
    detail = told(model.requests[1])["error"]["detail"]
    assert detail["retry_with"] == {"scope": PLATFORMS_PART}
    assert detail["also_read"] == [SOLARIS_PART]


def test_list_the_exact_40_sequence_ends_honest_about_what_it_left_out(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        tool_calls(("list_objects", {"scope": {"kind": "osagent"}})),
        compose_over_last(),
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "osagent"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "none_passed", "result_refs": ["r_1"]}]})),
    ])
    solaris = told(model.requests[2])
    # the read of Solaris's kind is one reading of the name: it runs, and takes in every other reading with it
    assert "error" not in solaris
    assert solaris["summary"]["by_kind"] == {"osagent": 3, "server": 6}
    assert len(model.requests) == 3
    # the first answer stands, and it is about every reading of the name
    assert sorted(set(listed(message))) == [("as400", "server"), ("linux", "server"), ("solaris", "osagent")]
    assert not any("not in this answer" in text for text in badges(message))
    assert "None of what is shown here is for OS Agent." not in badges(message)


def test_list_followed_as_told_reads_every_reading_of_the_name(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        follow("list_objects"),
        tool_calls(("list_objects", {"scope": SOLARIS_PART})),
        union_of_last_two(),
        compose_over_last(),
    ])
    first = told(model.requests[2])
    # the listing the refusal put right already takes in Solaris's kind
    assert first["summary"]["by_kind"] == {"server": 6, "osagent": 3}
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"]
    assert sorted(set(listed(message))) == [("as400", "server"), ("linux", "server"), ("solaris", "osagent")]
    assert len(listed(message)) == EVERY_OS_AGENT
    assert not any("not in this answer" in text for text in badges(message))


def test_count_as_on_40_the_name_is_read_as_what_ng_calls_it_not_an_absent_object(real_turn, estate):
    estate.search("OS Agent Server")
    every_os_agent(estate)
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("search_objects", {"query": "OS Agent Server"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}]})),
        # the put-right round has three model calls: both reads go in one step
        tool_calls(("list_objects", {"scope": PLATFORMS_PART}), ("list_objects", {"scope": SOLARIS_PART})),
        union_of_last_two(),
        compose_over_last(),
    ])
    searched = told(model.requests[1])
    assert searched.get("empty") is None
    note = " ".join(searched["notes"])
    assert "not the name of an object" in note
    assert "platforms linux, as400, kind server" in note and "platform solaris, kind osagent" in note
    claims = [claim for claim in message["claims"] if claim["verification"]["passed"]]
    assert [claim["kind"] for claim in claims] == ["count"]
    assert f"{EVERY_OS_AGENT}" in claims[0]["text"]
    assert "No object" not in json.dumps(message["blocks"])


def test_a_count_of_one_reading_is_told_to_list_and_combine_the_rest(real_turn, estate):
    every_os_agent(estate)
    _message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        tool_calls(("list_objects", {"scope": PLATFORMS_PART, "count_only": True})),
        compose_over_last(),
        compose_over_last(),
    ])
    counted = told(model.requests[2])
    # the count of one reading is read as the whole name's set, so there is nothing to list again and combine
    assert counted["summary"]["by_kind"] == {"server": 6, "osagent": 3}
    assert any("nothing else to read or combine" in note for note in counted["notes"])


TOP_5 = "top 5 OS Agent Servers by CPU usage this week"
CPU_OFFER = {"scope": {"kind": "server", "platform": "linux"}, "query": "cpu"}
CPU_READ = {"subject": {"scope": {"kind": "server", "platform": "linux"}}, "measure_ref": "m_1",
            "period": {"kind": "calendar", "calendar": "this_week"}, "ordering": {"direction": "desc", "limit": 5}}
SOLARIS_LEFT = "The OS Agent objects of Solaris are not in this answer."
IBM_I_LEFT = "Servers on OS Agent (IBM i) (another platform of the same family) are not in this answer."


def ranking_over_last():
    """compose_answer as gpt-4.1 sent it on .40: a top-5 ranking over the last result, asked about its set."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        refs = told(request).get("refs_out") or {}
        assert refs.get("result_ref"), f"the last call made no result: {json.dumps(told(request))[:600]}"
        return tool_calls(("compose_answer", {"claims": [{"kind": "ranking", "result_refs": [refs["result_ref"]],
                                                          "top_n": 5}],
                                              "asked": [{"form": "which", "about": [refs["selection_ref"]]}]}))
    return step


def scope_sent(args: dict[str, Any]) -> dict[str, Any]:
    return args.get("scope") or args["subject"]["scope"]


def test_top_the_exact_40_sequence_is_told_at_each_step_and_ranks_with_one_line_about_solaris(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn(TOP_5, [
        tool_calls(("capabilities", {"scope": {"kind": "osagent_server"}, "query": "cpu"})),
        tool_calls(("capabilities", CPU_OFFER)),
        # the model sends each call it was told about once more, as it stands
        tool_calls(("capabilities", CPU_OFFER)),
        tool_calls(("read_metrics", CPU_READ)),
        tool_calls(("read_metrics", CPU_READ)),
        ranking_over_last(),
        send_again(),
    ])
    first = told(model.requests[1])["error"]["detail"]
    assert first["retry_with"] == {"scope": PLATFORMS_PART, "query": "cpu"}
    assert first["also_read"] == [SOLARIS_PART]
    for at in (2, 4):
        left = told(model.requests[at])["error"]["detail"]
        assert left["why"] == "family_left_out"
        assert scope_sent(left["retry_with"]) == {"kind": "server", "platforms": ["linux", "as400"]}
    offered = " ".join(told(model.requests[3])["notes"])
    assert "scope platform as400, kind server; scope platform solaris, kind osagent" in offered
    [gap] = told(model.requests[6])["error"]["detail"]["errors"]
    assert "they leave out the Server objects of OS Agent (IBM i) and the OS Agent objects of Solaris" in gap
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"]
    assert {platform for platform, _kind in listed(message)} == {"linux"}
    assert [text for text in badges(message) if "Solaris" in text] == [SOLARIS_LEFT]
    assert IBM_I_LEFT in badges(message)


def test_top_followed_as_told_ranks_what_records_the_measure_and_says_what_does_not(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn(TOP_5, [
        tool_calls(("capabilities", {"scope": {"kind": "osagent_server"}, "query": "cpu"})),
        follow("capabilities"),
        tool_calls(("read_metrics", CPU_READ)),
        follow("read_metrics"),
        ranking_over_last(),
        send_again(),
    ])
    assert "as400" in told(model.requests[2])["summary"]["not_offered_on"]
    assert scope_sent(told(model.requests[3])["error"]["detail"]["retry_with"])["platforms"] == ["linux", "as400"]
    read = told(model.requests[4])
    assert [(one["platform"], one["status"]) for one in read["coverage"]["platforms"]] == [("linux", "covered"),
                                                                                           ("as400", "skipped")]
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"]
    assert "Objects on OS Agent (IBM i) were not measured: they have no metric of this kind." in badges(message)
    assert [text for text in badges(message) if "Solaris" in text] == [SOLARIS_LEFT]
    assert not any("another platform of the same family" in text for text in badges(message))


def test_kolik_as_on_40_the_class_word_dropped_and_the_whole_name_read(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn("Kolik mám OS Agent serverů?", [
        tool_calls(("list_objects", {"scope": {"class": "server", "platform": "osagent", "kind": "server"}})),
        follow("list_objects"),
        tool_calls(("list_objects", {"scope": SOLARIS_PART})),
        union_of_last_two(),
        compose_over_last(),
    ])
    assert told(model.requests[1])["error"]["detail"]["retry_with"] == {"scope": PLATFORMS_PART}
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"]
    assert len(listed(message)) == EVERY_OS_AGENT


def test_kolik_the_exact_40_sequence_is_told_what_the_name_also_stands_for(real_turn, estate):
    every_os_agent(estate)
    estate.items("linux", "server", class_="virtualization").items("as400", "server", class_="virtualization")
    message, model = real_turn("Kolik mám OS Agent serverů?", [
        tool_calls(("list_objects", {"scope": {"class": "server", "platform": "osagent", "kind": "server"}})),
        tool_calls(("list_objects", {"scope": {"class": "serversp", "platform": "osagent", "kind": "server"}})),
        tool_calls(("list_objects", {"scope": {"class": "serversp", "platform": "linux", "kind": "server"}})),
        follow("list_objects"),
        compose_over_last(),
        send_again(),
    ])
    assert told(model.requests[2])["error"]["detail"]["retry_with"]["scope"]["platforms"] == ["linux", "as400"]
    left_out = told(model.requests[3])["error"]["detail"]
    assert left_out["why"] == "family_left_out"
    assert left_out["retry_with"]["scope"]["platforms"] == ["linux", "as400"]
    # the servers of both platforms are counted with the rest of the name, so the answer leaves none of it out
    assert sorted(set(listed(message))) == [("as400", "server"), ("linux", "server"), ("solaris", "osagent")]
    assert not any("not in this answer" in text for text in badges(message))


def test_counterexample_the_linux_key_reads_linux_alone(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn("list the linux servers", [
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "server"}})),
        compose_over_last(),
    ])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == [None]
    assert not any("The name" in note for note in told(model.requests[1]).get("notes") or [])
    assert {platform for platform, _kind in listed(message)} == {"linux"}
    assert not any("Solaris" in text for text in badges(message))


def test_counterexample_os_agent_jobs_ask_nothing_of_solaris(real_turn, estate):
    for platform in ("linux", "as400"):
        estate.items(platform, "job")
    _message, model = real_turn("list OS Agent jobs", [
        tool_calls(("list_objects", {"scope": {"platforms": ["linux", "as400"], "kind": "job"}})),
        compose_over_last(),
    ])
    assert not any("solaris" in note for note in told(model.requests[1]).get("notes") or [])
