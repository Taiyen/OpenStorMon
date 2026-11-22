"""NG's OS Agent list is read at runtime, once per user and cache entry, and only a name of the list stands for it."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.tools import identity

from .conftest import agent_rows, cpu
from .steps import badges, compose_over_last, follow, told, tool_steps

A1_SERVERS = {"platforms": ["linux", "as400"], "kind": "server"}
A1_REST = [{"platform": "solaris", "kind": "osagent"}]


def said(meta, at, sentence: str) -> list[tuple[str, tuple[str, ...], str | None, tuple[tuple[str, str], ...]]]:
    return [(one.as_, one.platforms, one.kind, one.named_kinds) for one in identity.asked_scope(at(sentence), meta)]


def read_in(fake_ng, at, sentence: str):
    meta = identity.ng_metadata(at(sentence), fake_ng)
    meta.all_kinds()
    return meta


def no_family_word(message, model) -> None:
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == [None]
    assert not any("The name" in note for note in told(model.requests[1]).get("notes") or [])
    assert not any(word in text for text in badges(message) for word in ("Windows", "CDOM", "Solaris"))


# ----------------------------------------------------------------------------- names that are not the list's

def test_counterexample_solaris_os_agents_stay_the_solaris_kind(estate, fake_ng, at, real_turn):
    estate.agent_list().items("solaris", "osagent")
    sentence = "list all Solaris OS Agents"
    words = said(read_in(fake_ng, at, sentence), at, sentence)
    assert ("kind", ("solaris",), "osagent", ()) in words
    assert not any(one[0] == "platform" and "linux" in one[1] for one in words)
    message, model = real_turn(sentence, [
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}})), compose_over_last()])
    no_family_word(message, model)
    assert told(model.requests[1])["summary"]["count"] == 8


def test_counterexample_os_agent_ibm_i_servers_stay_the_ibm_i_servers(estate, fake_ng, at, real_turn):
    estate.agent_list().items("as400", "server").items("linux", "server")
    sentence = "list all OS Agent (IBM i) servers"
    words = said(read_in(fake_ng, at, sentence), at, sentence)
    assert ("platform", ("as400",), None, ()) in words
    message, model = real_turn(sentence, [
        tool_calls(("list_objects", {"scope": {"platform": "as400", "kind": "server"}})), compose_over_last()])
    no_family_word(message, model)
    assert told(model.requests[1])["summary"]["count"] == 6


def test_counterexample_linux_servers_are_not_widened(estate, fake_ng, at, real_turn):
    estate.agent_list().items("linux", "server").items("as400", "server")
    sentence = "list the Linux servers"
    words = said(read_in(fake_ng, at, sentence), at, sentence)
    assert ("platform", ("linux",), None, ()) in words
    message, model = real_turn(sentence, [
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "server"}})), compose_over_last()])
    no_family_word(message, model)
    assert told(model.requests[1])["summary"]["count"] == 36
    assert estate.agent_list_reads() == 0


def test_counterexample_os_agent_jobs_ask_nothing_of_the_list(estate, real_turn):
    estate.agent_list()
    for platform in ("linux", "as400"):
        estate.items(platform, "job")
    message, model = real_turn("list OS Agent jobs", [
        tool_calls(("list_objects", {"scope": {"platforms": ["linux", "as400"], "kind": "job"}})),
        compose_over_last(),
    ])
    no_family_word(message, model)
    assert "windows" not in str(told(model.requests[1]).get("notes"))


def test_counterexample_os_agent_jobs_sent_as_kind_osagent_are_not_told_to_read_the_list(estate, real_turn):
    estate.agent_list()
    _message, model = real_turn("list OS Agent jobs", [
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "osagent"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unknown_scope_value"}]})),
    ])
    refused = told(model.requests[1])["error"]
    assert refused["code"] == "unknown_scope_value"
    assert "also_read" not in refused["detail"]
    assert "whole list" not in str(refused) and "combine_selections" not in str(refused)


JOB_CPU = {"period": {"kind": "calendar", "calendar": "this_week"}}


def job_cpu(estate) -> None:
    estate.agent_list().every_listed_kind()
    for platform in ("linux", "as400"):
        estate.items(platform, "job")
        grain = f"architecture/class/virtualization/hw_type/{platform}/subsystem/job"
        estate.ng.add("GET", f"{grain}/metrics", response=[cpu("cpu_job", "CPU", default=True)])
        estate.ng.add("GET", f"{grain}/properties", params={"typed": "true"}, response=[])
        for what in ("charts", "metrics/withheld"):
            estate.ng.add("GET", f"{grain}/{what}", error={"status": 404, "kind": "status", "body": "not here"})


@pytest.mark.parametrize("tool,extra", [("read_metrics", {"ordering": {"direction": "desc", "limit": 5}}),
                                        ("distribution", {})])
def test_counterexample_os_agent_jobs_read_by_measure_are_not_told_to_read_the_list(estate, real_turn, tool, extra):
    job_cpu(estate)

    def measured(request):
        ref = told(request)["refs_out"]["measure_refs"][0]["ref"]
        return tool_calls((tool, {**JOB_CPU, **extra, "measure_ref": ref,
                                  "subject": {"scope": {"platform": "osagent", "kind": "job"}}}))

    _message, model = real_turn("top 5 OS Agent jobs by CPU usage this week", [
        tool_calls(("capabilities", {"scope": {"platforms": ["linux", "as400"], "kind": "job"}, "query": "cpu"})),
        measured,
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unknown_scope_value"}]})),
    ])
    refused = told(model.requests[2])["error"]
    assert refused["code"] == "unknown_scope_value"
    assert refused["detail"]["retry_with"]["subject"]["scope"] == {"kind": "job", "platforms": ["linux", "as400"]}
    also = refused["detail"].get("also_read") or []
    assert not any(one["platform"] == "windows" or one["kind"] == "cdom" for one in also)
    assert "whole list" not in str(refused)


# ----------------------------------------------------------------------------- the list's own rows decide

def test_the_name_stands_for_the_kinds_the_callers_list_holds_whatever_they_are(estate, fake_ng, at):
    grains = [("linux", "server"), ("solaris", "cdom"), ("power", "server")]
    estate.agent_list(agent_rows(grains))
    [one] = identity.read_as_vocabulary(at("list all OS Agents"), read_in(fake_ng, at, "list all OS Agents"),
                                        "OS Agents")
    assert one.platforms == ("linux", "as400")
    assert one.named_kinds == (("power", "server"), ("solaris", "cdom"))


def test_the_list_is_read_once_per_user_and_entry_and_only_for_its_name(estate, real_turn):
    estate.agent_list().every_listed_kind()
    for _turn in range(2):
        real_turn("list all OS Agent Servers", [
            tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
            tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                       "unavailable_reason": "unknown_scope_value"}]})),
        ])
    assert estate.agent_list_reads() == 1


# ----------------------------------------------------------------------------- an NG without the list

@pytest.mark.parametrize("status", [404, 500, None])
def test_without_the_list_the_name_is_read_by_ngs_labels_and_nothing_wrong_is_said(estate, real_turn, status):
    estate.agent_list_fails(status).every_listed_kind()
    message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        follow("list_objects"),
        compose_over_last(),
        compose_over_last(),
    ])
    detail = told(model.requests[1])["error"]["detail"]
    assert detail["retry_with"] == {"scope": A1_SERVERS}
    assert detail["also_read"] == A1_REST
    assert "os agents list" not in str(detail)
    assert not any("could not" in text.lower() for text in badges(message))


def test_a_missing_list_is_kept_like_an_answer_and_a_failed_read_is_asked_again_next_turn(estate, real_turn):
    estate.agent_list_fails(404)
    estate.agent_list_fails(500)
    steps = [tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
             tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                        "unavailable_reason": "unknown_scope_value"}]}))]
    real_turn("list all OS Agent Servers", steps)
    real_turn("list all OS Agent Servers", steps)
    # the 404 of the first turn stands for the entry: the recorded 500 is never asked
    assert estate.agent_list_reads() == 1


def test_a_failed_read_is_asked_once_in_its_turn_and_again_in_the_next(estate, real_turn):
    estate.agent_list_fails(500).every_listed_kind()
    def steps():
        return [tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})), follow("list_objects"),
                compose_over_last(), compose_over_last()]

    real_turn("list all OS Agent Servers", steps())
    assert estate.agent_list_reads() == 1
    real_turn("list all OS Agent Servers", steps())
    assert estate.agent_list_reads() == 2


def test_an_ng_that_names_no_definitions_revision_is_never_asked_for_the_list(estate, real_turn, clock):
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    estate.agent_list().every_listed_kind()
    _message, model = real_turn("list all OS Agent Servers", [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unknown_scope_value"}]})),
    ])
    assert told(model.requests[1])["error"]["detail"]["retry_with"] == {"scope": A1_SERVERS}
    assert estate.agent_list_reads() == 0
