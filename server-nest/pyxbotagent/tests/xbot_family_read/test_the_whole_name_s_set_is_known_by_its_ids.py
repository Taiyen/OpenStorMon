"""The set of a name's whole list is never taken for the scope the listing was sent, which names only part of it."""

from __future__ import annotations

from pyxbotagent.tools.sets import ng_scopes, selection_scope

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}


def held_set(run, store, ctx, scope: dict, sentence: str):
    answer = run("list_objects", {"scope": scope}, sentence=sentence).to_json()
    return store.get_selection(ctx, answer["refs_out"]["selection_ref"])


def test_the_whole_list_s_set_has_no_one_scope(run, estate, store, ctx, at_tool):
    estate.agent_list().every_kind()
    selection = held_set(run, store, ctx, SERVERS, "list all OS Agent Servers")
    assert selection.total_count == 55
    assert selection_scope(at_tool("list all OS Agent Servers"), store, selection) is None
    assert ng_scopes(at_tool("list all OS Agent Servers"), store, selection) is None


def test_counterexample_a_plain_listing_s_set_keeps_its_one_scope(run, estate, store, ctx, at_tool):
    estate.agent_list().every_kind()
    selection = held_set(run, store, ctx, {"platform": "solaris", "kind": "osagent"}, "list all Solaris OS Agents")
    assert selection.total_count == 8
    assert selection_scope(at_tool("list all Solaris OS Agents"), store, selection) == {
        "kind": "osagent", "platforms": ["solaris"]}
