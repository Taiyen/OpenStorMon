"""A count asked alone is the subject of what follows: "list them" lists what it counted, never an earlier set."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import prompt
from pyxbotagent.agent.translation import SAY_TOOL

POSTGRES = {"platform": "postgres", "class": "database", "kind": "dbfolders"}
HOSTS_3PAR = {"platform": "3par", "kind": "host"}
HOST_NAMES = ["host-a", "host-b", "host-c", "host-d", "host-e", "host-f"]
CLUSTER_NAMES = ["pg-alpha.example", "pg-beta.example", "pg-gamma.example"]


def _compose(*claims: dict[str, Any], asked: list[dict[str, Any]] | None = None, language: str = "en"):
    args: dict[str, Any] = {"claims": list(claims), "language": language}
    if asked is not None:
        args["asked"] = asked
    return tool_calls(("compose_answer", args))


def _count(result: str) -> dict[str, Any]:
    return {"kind": "count", "result_refs": [result]}


def _listed(message: dict[str, Any]) -> list[str]:
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    index = [one["key"] for one in table["config"]["columns"]].index("name")
    return [row[index]["text"] for row in table["config"]["rows_inline"]]


def _working_state(model) -> str:
    return model.requests[0]["messages"][1]["content"]


def _state(model) -> str:
    return model.requests[0]["messages"][-2]["content"]


def _postgres_then_3par_hosts(turn, estate) -> dict[str, Any]:
    """The first two turns of the thread that went wrong, call for call: PostgreSQL clusters, then 3PAR hosts."""
    estate.nothing_named("PostgresSQL")
    first, _ = turn("How many items are under PostgresSQL", [
        tool_calls(("search_objects", {"query": "PostgresSQL"})),
        tool_calls(("platforms", {"query": "PostgresSQL"})),
        tool_calls(("devices", {"platform": "postgres"})),
        tool_calls(("list_objects", {"scope": POSTGRES})),
        _compose(_count("r_3")),
    ])
    assert _listed(first) == CLUSTER_NAMES
    second, _ = turn("how many 3PAR Hosts are there?", [
        tool_calls(("list_objects", {"scope": HOSTS_3PAR, "count_only": True})),
        _compose(_count("r_4"), asked=[{"form": "which", "about": []}]),
    ])
    return second


def test_list_them_after_a_count_reads_the_counted_objects_never_the_set_listed_before(turn, estate, fake_ng):
    second = _postgres_then_3par_hosts(turn, estate)
    [claim] = second["claims"]
    assert claim["text"] == "XorMon counts 6 3PAR Hosts."
    [block] = second["blocks"]
    assert block["type"] == "value" and block["title"] == "6 3PAR Hosts"
    assert block["config"]["subject"]["label"] == "3PAR Hosts"
    # that no row was read stays in the check, not in what the person hears
    assert "R-COUNT-ONLY" in claim["verification"]["rule"] and claim["count_only"] is True

    third, model = turn("list them", [
        tool_calls(("list_objects", {"scope": HOSTS_3PAR})),
        _compose(_count("r_5"), asked=[{"form": "which", "about": []}]),
    ])
    working = _working_state(model)
    assert ('- Subject: the 6 object rows r_4 counted with list_objects {"scope": {"platform": "3par", "kind": '
            '"host"}} - the answer of turn 2 was about it.') in working
    assert 'list or read them with list_objects {"scope": {"platform": "3par", "kind": "host"}} without count_only' \
        in working
    assert "none confirmed" not in working and "s_2" not in working
    # the count named no object, so nothing is said to be what "it" means
    assert '"it", "its ..." mean' not in working
    state = _state(model)
    assert "- s_1 3 objects, complete, in the order NG listed them, older: last in turn 1" in state
    assert "- s_2 3 objects, complete, in the order NG listed them, older: last in turn 1" in state
    assert _listed(third) == HOST_NAMES


@pytest.mark.parametrize("stale", ["read", "compose", "batch"])
def test_wrong_subject_recovers_one_count_recipe_without_asking_the_model_to_rebuild_it(turn, estate, fake_ng, stale):
    _postgres_then_3par_hosts(turn, estate)
    before = len(fake_ng.requests)
    wrong = (_compose(_count("r_3")) if stale == "compose" else
             tool_calls(*([("read_selection", {"selection_ref": "s_2"})] * (2 if stale == "batch" else 1))))
    answer, model = turn("list them", [wrong, _compose(_count("r_5"))])
    assert _listed(answer) == HOST_NAMES
    assert len(model.requests) == 2
    reads = [body for method, path, body in fake_ng.requests[before:] if path == "architecture/items"]
    assert reads and all(body["subject"]["hw_type"] == "3par" and body["subject"]["subsystem"] == "host"
                         and not body.get("count") for body in reads)
    messages = model.requests[-1]["messages"]
    synthetic = [one for one in messages if one.get("role") == "assistant"
                 and any(call.get("id", "").startswith("count_listing_") for call in one.get("tool_calls") or [])]
    assert len(synthetic) == 1


def test_count_recipe_recovery_does_not_pick_one_of_two_counted_scopes(turn, estate, fake_ng):
    turn("how many 3PAR hosts and pools are there?", [tool_calls(
        ("list_objects", {"scope": HOSTS_3PAR, "count_only": True}),
        ("list_objects", {"scope": {"platform": "3par", "kind": "pool"}, "count_only": True})),
        _compose(_count("r_1"), _count("r_2"))])
    before = len(fake_ng.requests)
    answer, model = turn("list them", [tool_calls(("list_objects", {"scope": POSTGRES})), tool_calls(
        ("list_objects", {"scope": HOSTS_3PAR}),
        ("list_objects", {"scope": {"platform": "3par", "kind": "pool"}})),
        _compose(_count("r_3"), _count("r_4"))])
    assert len(model.requests) == 3
    assert _tables(answer) == [HOST_NAMES, ["pool-a", "pool-b"]]
    assert all(body["subject"]["hw_type"] == "3par"
               for _, path, body in fake_ng.requests[before:] if path == "architecture/items")
    assert not any("code repeats its stored recipe" in step["summary"] for step in answer["trace"])


def test_a_successful_listing_in_the_same_batch_cancels_recovery(turn, estate):
    _postgres_then_3par_hosts(turn, estate)
    answer, _ = turn("list them", [tool_calls(
        ("read_selection", {"selection_ref": "s_2"}), ("list_objects", {"scope": HOSTS_3PAR})),
        _compose(_count("r_5"))])
    assert _listed(answer) == HOST_NAMES
    assert not any("code repeats its stored recipe" in step["summary"] for step in answer["trace"])


@pytest.mark.parametrize("asked", [None, [{"form": "which", "about": []}]])
@pytest.mark.parametrize("follow", ["list them", "show those", "list all", "list them again"])
def test_an_aggregate_count_cannot_be_followed_by_composing_the_older_list(turn, estate, asked, follow):
    turn("list PostgreSQL clusters", [tool_calls(("list_objects", {"scope": POSTGRES})), _compose(_count("r_1"))])
    count, _ = turn("How many 3PAR hosts are there?", [tool_calls(("aggregate_objects", {
        "scope": HOSTS_3PAR, "operation": "count", "language": "en", "asked": [{"form": "count", "about": []}],
    }))])
    assert count["claims"][0]["count"] == 6
    third, model = turn(follow, [
        _compose(_count("r_1"), asked=asked),
        tool_calls(("read_selection", {"selection_ref": "s_2"})),
        _compose(_count("r_2"), asked=asked),
    ])
    assert len(model.requests) == 3, third
    assert any(step.get("refusal_code") == "malformed_request" for step in third["trace"]), third
    assert _listed(third) == HOST_NAMES


@pytest.mark.parametrize("follow", ["list them", "list all"])
def test_listing_the_aggregate_subject_cannot_repeat_only_its_number(turn, estate, follow):
    turn("How many 3PAR hosts are there?", [tool_calls(("aggregate_objects", {
        "scope": HOSTS_3PAR, "operation": "count", "language": "en", "asked": [{"form": "count", "about": []}],
    }))])
    third, model = turn(follow, [
        _compose(_count("r_2")),
        tool_calls(("read_selection", {"selection_ref": "s_1"})),
        _compose(_count("r_1")),
    ])
    assert len(model.requests) == 3, third
    assert _listed(third) == HOST_NAMES


@pytest.mark.parametrize("selection", ["s_1", "s_2"])
def test_a_rejected_aggregate_during_a_listing_does_not_poison_the_correct_listing(turn, estate, selection):
    turn("list PostgreSQL clusters", [tool_calls(("list_objects", {"scope": POSTGRES})), _compose(_count("r_1"))])
    turn("How many 3PAR hosts are there?", [tool_calls(("aggregate_objects", {
        "scope": HOSTS_3PAR, "operation": "count", "language": "en", "asked": [{"form": "count", "about": []}],
    }))])
    answer, model = turn("list them", [
        tool_calls(("aggregate_objects", {"selection_ref": selection, "operation": "count", "language": "en",
                                          "asked": [{"form": "count", "about": [selection]}]})),
        tool_calls(("read_selection", {"selection_ref": "s_2"})), _compose(_count("r_2")),
    ])
    assert len(model.requests) == 3, answer
    assert _listed(answer) == HOST_NAMES


def test_listing_after_two_aggregate_counts_keeps_both_answered_selections(turn, estate):
    turn("List 3PAR hosts and pools", [
        tool_calls(("list_objects", {"scope": HOSTS_3PAR}),
                   ("list_objects", {"scope": {"platform": "3par", "kind": "pool"}})),
        _compose(_count("r_1"), _count("r_2")),
    ])
    asked = [{"form": "count", "about": [ref]} for ref in ("s_1", "s_2")]
    turn("How many of each are there?", [tool_calls(*[("aggregate_objects", {
        "selection_ref": ref, "operation": "count", "language": "en", "asked": asked,
    }) for ref in ("s_1", "s_2")])])
    answer, _ = turn("list them", [
        tool_calls(("read_selection", {"selection_ref": "s_1"}), ("read_selection", {"selection_ref": "s_2"})),
        _compose(_count("r_1"), _count("r_2")),
    ])
    assert _tables(answer) == [HOST_NAMES, ["pool-a", "pool-b"]], answer


def test_a_count_asked_first_is_the_subject_and_says_how_its_rows_are_read(turn, estate):
    turn("how many VMware VMs are there?", [
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "count_only": True})),
        _compose(_count("r_1")),
    ])
    _, model = turn("show them", [tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}})),
                                  _compose(_count("r_2"))])
    working = _working_state(model)
    assert ('- Subject: the 4 object rows r_1 counted with list_objects {"scope": {"platform": "vmware", "kind": '
            '"vm"}}') in working
    assert "without count_only" in working


def test_a_listing_after_the_count_is_the_new_subject_and_the_count_is_left_behind(turn, estate):
    _postgres_then_3par_hosts(turn, estate)
    # the person names the clusters again: the listing of them is read and becomes what follows are about
    third, _ = turn("list the PostgreSQL clusters again", [tool_calls(("list_objects", {"scope": POSTGRES})),
                                                          _compose(_count("r_5"))])
    assert _listed(third) == CLUSTER_NAMES
    _, model = turn("how many are they?", [_compose(_count("r_5"))])
    working = _working_state(model)
    assert "- Subject: s_3 (3 objects, in the order NG listed them) - the answer of turn 3 was about it." in working
    assert "counted with" not in working
    state = _state(model)
    # the clusters are members of the subject, so they are not older although turn 1 found them
    assert "- o_1 pg-alpha.example · dbfolders · postgres (determined)" in state
    assert "- s_3 3 objects, complete, in the order NG listed them\n" in state
    assert "- s_2 3 objects, complete, in the order NG listed them, older: last in turn 1" in state


def test_counterpart_a_list_shown_last_is_the_subject_and_its_rows_are_them(turn, estate):
    turn("how many 3PAR Hosts are there?", [
        tool_calls(("list_objects", {"scope": HOSTS_3PAR, "count_only": True})), _compose(_count("r_1"))])
    turn("list the 3PAR pools", [tool_calls(("list_objects", {"scope": {"platform": "3par", "kind": "pool"}})),
                                 _compose(_count("r_2"))])
    _, model = turn("list them", [_compose(_count("r_2"))])
    working = _working_state(model)
    assert "- Subject: s_1 (2 objects, in the order NG listed them) - the answer of turn 2 was about it." in working
    assert "r_1" not in working


def _czech(request: dict[str, Any]) -> dict[str, Any]:
    import json

    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [f"Česky: {one}" for one in asked["texts"]]}))


@pytest.mark.parametrize("sentence", ["vypiš je", "list them"])
def test_a_count_asked_in_czech_is_the_subject_the_same_way(turn, estate, sentence):
    estate.nothing_named("PostgresSQL")
    turn("Kolik položek je pod PostgreSQL?", [tool_calls(("list_objects", {"scope": POSTGRES})),
                                               _compose(_count("r_1"), language="cs"), _czech])
    second, _ = turn("kolik je 3PAR hostů?", [
        tool_calls(("list_objects", {"scope": HOSTS_3PAR, "count_only": True})),
        _compose(_count("r_2"), language="cs"), _czech])
    assert second["language"] == "cs"
    third, model = turn(sentence, [tool_calls(("list_objects", {"scope": HOSTS_3PAR})), _compose(_count("r_3"),
                                                                                                 language="cs"),
                                   _czech])
    working = _working_state(model)
    assert ('- Subject: the 6 object rows r_2 counted with list_objects {"scope": {"platform": "3par", "kind": '
            '"host"}}') in working
    assert "s_1" not in working
    assert _listed(third) == HOST_NAMES


def test_the_rule_says_them_point_at_the_rows_the_subject_or_last_answer_has():
    text = prompt.instructions(["value"])
    assert '"them", "those", "their memory" point at the rows the last answer showed or its subject\'s' in text
    assert "unread rows are read as the working state says" in text
    assert "What is marked older is taken only when the sentence names it or points at it." in text


POOLS_3PAR = {"platform": "3par", "kind": "pool"}
HOSTS_CALL = 'list_objects {"scope": {"platform": "3par", "kind": "host"}}'
POOLS_CALL = 'list_objects {"scope": {"platform": "3par", "kind": "pool"}}'


def _tables(message: dict[str, Any]) -> list[list[str]]:
    listed = []
    for table in (block for block in message["blocks"] if block["type"] == "table"):
        index = [one["key"] for one in table["config"]["columns"]].index("name")
        listed.append([row[index]["text"] for row in table["config"]["rows_inline"]])
    return listed


@pytest.mark.parametrize(("asked", "follow", "language"), [
    ("how many 3PAR hosts and 3PAR pools are there?", "list them", "en"),
    ("kolik je 3PAR hostů a 3PAR poolů?", "vypiš je", "cs")])
def test_list_them_after_two_counts_in_one_answer_lists_both_never_one_alone(turn, estate, asked, follow, language):
    translated = [_czech] if language == "cs" else []
    first, _ = turn(asked, [
        tool_calls(("list_objects", {"scope": HOSTS_3PAR, "count_only": True}),
                   ("list_objects", {"scope": POOLS_3PAR, "count_only": True})),
        _compose(_count("r_1"), _count("r_2"), language=language), *translated])
    assert [block["config"]["value"]["number"] for block in first["blocks"]] == [6, 2]
    second, model = turn(follow, [
        tool_calls(("list_objects", {"scope": HOSTS_3PAR}), ("list_objects", {"scope": POOLS_3PAR})),
        _compose(_count("r_3"), _count("r_4"), language=language), *translated])
    working = _working_state(model)
    assert (f"- Subject: the 6 object rows r_1 counted with {HOSTS_CALL}; the 2 object rows r_2 counted with "
            f"{POOLS_CALL} - the answer of turn 1 was about it.") in working
    assert ('"them", "those", "their ..." mean the rows of all of these together, never of one alone, each read on '
            f'its own: the object rows r_1 counted (list them with {HOSTS_CALL} without count_only); the object rows '
            f'r_2 counted (list them with {POOLS_CALL} without count_only); never from a set marked older.') in working
    # neither count alone is what "them" means
    assert "mean these object rows" not in working
    assert _tables(second) == [HOST_NAMES, ["pool-a", "pool-b"]]


def test_counterpart_after_two_counts_a_listing_of_one_of_them_is_the_new_subject_alone(turn, estate):
    turn("how many 3PAR hosts and 3PAR pools are there?", [
        tool_calls(("list_objects", {"scope": HOSTS_3PAR, "count_only": True}),
                   ("list_objects", {"scope": POOLS_3PAR, "count_only": True})),
        _compose(_count("r_1"), _count("r_2"))])
    turn("list the 3PAR pools", [tool_calls(("list_objects", {"scope": POOLS_3PAR})), _compose(_count("r_3"))])
    _, model = turn("how many are they?", [_compose(_count("r_3"))])
    working = _working_state(model)
    assert "- Subject: s_1 (2 objects, in the order NG listed them) - the answer of turn 2 was about it." in working
    assert "counted with" not in working and "r_1" not in working
