"""A name NG gives several things reads as all of them; a kind a platform lacks is put right; no zero by construction."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools import identity

from .test_xbot_001_replays import (PLATFORMS_PART, SOLARIS_PART, badges, compose_over_last, every_os_agent, listed,
                                    send_again, told)


def reading(meta, at, sentence: str, phrase: str) -> identity.WordReading:
    [one] = identity.read_as_vocabulary(at(sentence), meta, phrase)
    return one


def test_a_name_ng_gives_a_platform_and_another_platform_s_kind_reads_as_both(meta, at):
    one = reading(meta, at, "list all OS Agent Servers", "OS Agent")
    assert one.platforms == ("linux", "as400")
    assert one.named_kinds == (("solaris", "osagent"),)
    assert one.own_kinds == ("server",)


def test_counterexample_a_platform_key_or_a_name_nothing_else_wears_reads_as_itself(meta, at):
    assert reading(meta, at, "list linux servers", "linux").platforms == ("linux",)
    assert getattr(reading(meta, at, "list linux servers", "linux"), "named_kinds", ()) == ()
    assert reading(meta, at, "list kubernetes clusters", "kubernetes").platforms == ("kubernetes",)
    assert getattr(reading(meta, at, "list kubernetes clusters", "kubernetes"), "named_kinds", ()) == ()
    assert reading(meta, at, "list solaris cdoms", "solaris").platforms == ("solaris",)


def test_the_one_named_choice_reads_the_name_as_its_platform_alone(meta, at, monkeypatch):
    monkeypatch.setattr(identity, "NAME_STANDS_FOR", "platform")
    one = reading(meta, at, "list all OS Agent Servers", "OS Agent")
    assert one.platforms == ("linux",)
    assert one.named_kinds == ()


def test_with_the_platform_choice_the_count_is_of_the_platform_s_servers(real_turn, estate, monkeypatch):
    monkeypatch.setattr(identity, "NAME_STANDS_FOR", "platform")
    every_os_agent(estate)
    message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        lambda request: tool_calls(("list_objects", told(request)["error"]["detail"]["retry_with"])),
        compose_over_last(),
    ])
    assert told(model.requests[1])["error"]["detail"]["retry_with"] == {"scope": {"platform": "linux",
                                                                                  "kind": "server"}}
    assert sorted(set(listed(message))) == [("linux", "server")]
    assert not any("not in this answer" in text and "Solaris" in text for text in badges(message))


# ----------------------------------------------------------------------------- a kind the platform does not record

def refused(run, sentence: str, scope: dict[str, Any]) -> dict[str, Any]:
    outcome = run("list_objects", {"scope": scope}, sentence=sentence)
    assert outcome.refusal is not None, outcome.to_json()
    return outcome.to_json()["error"]


def test_the_platform_s_name_sent_as_a_kind_is_put_right_to_its_servers_and_the_rest_of_the_name(run, meta):
    error = refused(run, "how many OS Agent Servers are there?", {"platform": "linux", "kind": "osagent"})
    assert error["detail"]["retry_with"] == {"scope": PLATFORMS_PART}
    assert error["detail"]["also_read"] == [SOLARIS_PART]
    assert "meant only when Solaris is named" not in error["message"]


def test_a_kind_the_platform_does_not_record_is_put_right_to_the_kind_the_sentence_names(run, meta):
    error = refused(run, "list the windows VMs", {"platform": "windows", "kind": "esxi"})
    assert error["detail"]["retry_with"] == {"scope": {"platform": "windows", "kind": "vm"}}
    assert "Windows / Hyper-V records" in error["detail"]["next_step"]


def test_counterexample_with_no_kind_in_the_sentence_the_kinds_recorded_are_said_and_nothing_is_picked(run, meta):
    error = refused(run, "what does windows have?", {"platform": "windows", "kind": "esxi"})
    assert "retry_with" not in error["detail"]
    assert "Windows / Hyper-V records Server (server), VM (vm) and Cluster (cluster)" in error["detail"]["next_step"]


# ----------------------------------------------------------------------------- no zero by construction

def test_the_solaris_set_narrowed_to_linux_is_refused_never_said_as_none_passed(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        tool_calls(("list_objects", {"scope": {"kind": "osagent"}})),
        compose_over_last(),
        tool_calls(("narrow_selection", {"selection_ref": "s_1", "platforms": ["linux"]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "none_passed", "result_refs": ["r_1"]}]})),
        send_again(),
    ])
    # the read of Solaris's kind takes in the whole name, so its set holds the linux servers and the first answer stands
    assert told(model.requests[2])["summary"]["by_platform"] == {"solaris": 3, "linux": 4, "as400": 2}
    assert len(model.requests) == 3
    assert not [claim for claim in message["claims"] if claim["kind"] == "none_passed"
                and claim["verification"]["passed"]]


def test_counterexample_a_narrowing_to_a_platform_of_the_set_s_kind_narrows(run, meta, estate):
    every_os_agent(estate)
    listed_ = run("list_objects", {"scope": PLATFORMS_PART}, sentence="list all OS Agent Servers")
    selection = listed_.to_json()["refs_out"]["selection_ref"]
    narrowed = run("narrow_selection", {"selection_ref": selection, "platforms": ["as400"]},
                   sentence="list all OS Agent Servers")
    assert narrowed.refusal is None, narrowed.to_json()
    assert narrowed.to_json()["summary"]["kept"] == 2


def test_the_scope_told_never_offers_a_filter_as_the_way_to_a_named_platform():
    from pyxbotagent.compose import asked

    assert "or a filter" not in asked.SCOPE_TOLD
    assert "none_passed only over that read" in asked.SCOPE_TOLD


# ----------------------------------------------------------------------------- guards

def test_guard_kubernetes_clusters_stay_kubernetes(real_turn, estate):
    estate.items("kubernetes", "cluster")
    message, model = real_turn("show me all kubernetes clusters", [
        tool_calls(("list_objects", {"scope": {"platform": "kubernetes", "kind": "cluster"}})),
        compose_over_last(),
    ])
    assert sorted(set(listed(message))) == [("kubernetes", "cluster")]
    assert not any("The name" in note for note in told(model.requests[1]).get("notes") or [])
    assert json.dumps(message["claims"]).count('"passed": true') == 1


@pytest.mark.parametrize("phrase", ["VMware", "ESXi", "Windows / Hyper-V", "Solaris"])
def test_guard_names_nothing_else_wears_have_no_other_readings(meta, at, phrase):
    for one in identity.read_as_vocabulary(at(f"list {phrase}"), meta, phrase):
        assert getattr(one, "named_kinds", ()) == ()


def test_reading_a_platform_name_asks_ng_for_no_kinds(estate, fake_ng, at):
    meta = identity.ng_metadata(at("find VMware"), fake_ng)
    before = len(fake_ng.requests)
    [one] = identity.read_as_vocabulary(at("find VMware"), meta, "VMware")
    # the catalog's sibling VMware Tanzu is filed by NG under Container, so the name of VMware stays VMware alone
    assert one.platforms == ("vmware",)
    assert fake_ng.requests[before:] == []


def test_a_count_of_part_of_the_name_is_told_to_list_it_again_to_combine(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("list_objects", {"scope": PLATFORMS_PART, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                                       "asked": [{"form": "which", "about": []}]})),
        send_again(),
    ])
    # a count of part of the name is read as the whole name's set, so it needs no second listing to combine
    assert len(model.requests) == 2
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"].startswith("9 objects")
    assert "The OS Agent objects of Solaris are not in this answer." not in badges(message)


def test_counterexample_a_read_of_a_named_object_is_not_told_about_the_rest_of_the_name(real_turn, estate):
    every_os_agent(estate)
    estate.search("linux-server-01", {"item_id": "linux-server-1", "label": "linux-server-01", "hw_type": "linux",
                                      "class": "virtualization", "subsystem": "server"})
    _message, model = real_turn("list the OS Agent server linux-server-01", [
        tool_calls(("search_objects", {"query": "linux-server-01"})),
        compose_over_last(),
        send_again(),
    ])
    assert not any("The name" in note for note in told(model.requests[1]).get("notes") or [])
