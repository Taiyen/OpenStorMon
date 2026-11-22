"""A name of several words NG ends in a plural is read with that last word in the singular; a word on its own never."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity

POWER_SERVERS = "How many IBM Power System servers start with p10?"
POWER_LPARS = "Which IBM Power System LPARs start with p10?"


@pytest.mark.parametrize("said, written", [("ibm power system", "IBM Power Systems"),
                                           ("amazon web service", "Amazon Web Services"),
                                           ("lan other", "LAN Others"), ("job server total", "Job Server Totals"),
                                           ("robotic accessor", "Robotic Accessors"),
                                           ("i/o station", "I/O Stations")])
def test_a_plural_name_of_several_words_is_spelled_with_its_last_word_in_the_singular(said, written):
    assert identity.spelled_alike(said, written)


@pytest.mark.parametrize("said, written", [("na", "NAS"), ("os", "OSS"), ("qo", "QoS"), ("job", "Jobs"),
                                           ("system", "Systems"), ("storage clas", "Storage Class"),
                                           ("wait clas", "Wait Class"), ("gpu proces", "GPU Process"),
                                           ("io bu", "IO Bus"), ("emc ec", "EMC ECS"),
                                           ("power system", "IBM Power Systems"),
                                           ("ibm powers system", "IBM Power Systems")])
def test_counterexample_a_single_word_a_short_last_word_or_other_leading_words_are_never_cut(said, written):
    assert not identity.spelled_alike(said, written)


@pytest.mark.parametrize("phrase, kinds", [("job server total", {("veeam", "jobservertotals")}),
                                           ("robotic accessor", {("ibmts4500", "accessor")}),
                                           ("i/o station", {("ibmts4500", "iostation"), ("ibmts4500", "iostations")})])
def test_a_kind_of_several_words_is_found_with_its_plural_last_word_in_the_singular(meta, phrase, kinds):
    found = meta.kinds_spelled(phrase, identity._held_platforms(meta))
    assert {(platform, kind) for platform, kind, _label in found} == kinds


@pytest.mark.parametrize("phrase", ["na", "os", "qo", "server total", "storage clas", "wait clas", "gpu proces"])
def test_counterexample_no_kind_is_found_by_one_word_cut_or_by_its_last_words_alone(meta, phrase):
    assert meta.kinds_spelled(phrase, identity._held_platforms(meta)) == []


def test_counterexample_the_singular_job_still_reads_no_plural_kind(meta):
    found = meta.kinds_spelled("job", identity._held_platforms(meta))
    assert {kind for _platform, kind, _label in found} == {"job"}


@pytest.mark.parametrize("text, words, platform", [
    ("show IBM Power System servers", "ibm power system", "power"),
    ("Show all Amazon Web Service EC2 instances", "amazon web service", "aws"),
    ("list the LAN Other devices", "lan other", "lanothers")])
def test_a_platform_named_with_its_last_word_in_the_singular_is_read_whole(read_as, scope_of, text, words, platform):
    assert ("platform", platform) in read_as(text)[words]
    assert ("platform", platform) in scope_of(text)[words]
    pieces = set(words.split())
    assert not pieces & set(read_as(text)) and not pieces & set(scope_of(text))


def test_the_leftover_words_of_a_platform_name_read_no_kind(read_as, scope_of):
    assert ("kind", "system") not in set().union(*read_as("show IBM Power System servers").values())
    assert ("kind", "service") not in set().union(*scope_of("Show all Amazon Web Service EC2 instances").values())


def test_a_kind_named_with_its_last_word_in_the_singular_is_read_whole(read_as, scope_of):
    text = "Which Veeam job server total is highest?"
    assert read_as(text)["job server total"] == {("kind", "jobservertotals")}
    assert scope_of(text)["job server total"] == {("kind", "jobservertotals")}
    assert "job" not in scope_of(text)


def p10_servers(made):
    return (made.row("l1", "p10-lpar1", "power", "vm"), made.row("s1", "p10-srv", "power", "server"),
            made.row("s2", "p10-srv2", "linux", "server"), made.row("h1", "p10-ilo", "hpeilo", "system"))


def test_power_system_servers_count_only_the_power_servers(names_starting, made):
    answer = names_starting(POWER_SERVERS, "p10", *p10_servers(made))
    assert answer.summary["count"] == 1
    assert answer.summary["by_kind"] == {"server": 1} and answer.summary["by_platform"] == {"power": 1}


def p10_lpars(made):
    return (made.row("l1", "p10-lpar1", "power", "vm"), made.row("l2", "p10-lpar2", "power", "vm"),
            made.row("s1", "p10-srv", "power", "server"), made.row("v1", "p10-vm", "vmware", "vm"))


def test_power_system_lpars_count_only_the_power_lpars(names_starting, made):
    answer = names_starting(POWER_LPARS, "p10", *p10_lpars(made))
    assert answer.summary["count"] == 2
    assert answer.summary["by_kind"] == {"vm": 2} and answer.summary["by_platform"] == {"power": 2}


@pytest.mark.parametrize("text, platform, kind", [("How many OS Agent servers start with p10?", "linux", "server"),
                                                  ("How many HPE iLO systems start with p10?", "hpeilo", "system")])
def test_counterexample_another_platform_and_its_own_kind_word_count_their_own_objects(names_starting, made, text,
                                                                                      platform, kind):
    answer = names_starting(text, "p10", *p10_servers(made))
    assert answer.summary["by_kind"] == {kind: 1} and answer.summary["by_platform"] == {platform: 1}


def test_a_count_of_power_system_lpars_counts_no_vmware_vm(turn, world, made, meta):
    world.registry.tool("search_objects")(identity.search_objects)
    made.names_starting("p10", *p10_lpars(made))
    count = {"claims": [{"kind": "count", "result_refs": ["r_1"]}]}
    message, _model = turn(POWER_LPARS, [tool_calls(("search_objects", {"query": "p10", "name_op": "prefix"})),
                                         tool_calls(("compose_answer", count)),
                                         tool_calls(("compose_answer", count))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2, claim["text"]


def test_a_last_word_cut_to_three_letters_ending_in_s_is_still_read_whole(read_as, scope_of):
    assert read_as("list the io bus usage")["io bus"] == {("kind", "sysbus")}
    assert scope_of("list the io bus usage")["io bus"] == {("kind", "sysbus")}


def _statuses(answer) -> list[tuple[str, str]]:
    return [(one["kind"], one["status"]) for one in answer.extras["candidates"]]


@pytest.mark.parametrize("text, name, kind, other", [
    ("show the io bus p10-x", "p10-x", ("power", "sysbus"), ("power", "server")),
    ("show the job server total js-01", "js-01", ("veeam", "jobservertotals"), ("linux", "job"))])
def test_a_kind_said_before_a_name_with_its_plural_last_word_in_the_singular_narrows_the_matches(name_found, made,
                                                                                              text, name, kind, other):
    answer = name_found(text, name, made.row("k1", name, *kind), made.row("o1", name, *other))
    assert _statuses(answer) == [(kind[1], "determined")]


def test_counterexample_a_word_on_its_own_before_a_name_is_never_ngs_plural_cut(name_found, made):
    answer = name_found("show the job js-02", "js-02", made.row("k1", "js-02", "veeam", "jobs"),
                        made.row("o1", "js-02", "linux", "job"))
    assert _statuses(answer) == [("job", "determined")]
