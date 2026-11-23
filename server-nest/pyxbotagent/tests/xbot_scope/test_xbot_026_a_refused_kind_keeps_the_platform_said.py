"""XBOT-026: 'show me all kubernetes clusters', the model sends the kind k8s_cluster, which NG does not know. The
refusal puts the call right within what the person said - the platform they named and its kind - so recovering from
it never widens the answer to every cluster. A platform they did not say is never added. Every name is a
placeholder."""

from __future__ import annotations

import pytest

from pyxbotagent.core.errors import RETRY_WITH


@pytest.mark.parametrize("sentence, kind, platform", [
    ("show me all kubernetes clusters", "k8s_cluster", "kubernetes"),
    ("show me all k8s clusters", "k8s_cluster", "kubernetes"),
    ("list the openshift clusters", "openshift_cluster", "openshift"),
    ("list the kubernetes nodes", "kubernetes_node", "kubernetes"),
])
def test_a_kind_word_carrying_the_platform_said_is_put_right_to_that_platform_and_its_kind(run, meta, sentence, kind,
                                                                                          platform):
    outcome = run("list_objects", {"scope": {"kind": kind}}, sentence=sentence)
    assert outcome.refusal_code == "unknown_scope_value"
    detail = outcome.refusal.detail
    assert detail[RETRY_WITH] == {"scope": {"platform": platform, "kind": kind.split("_", 1)[1]}}
    assert detail["kinds_like"][0]["platform"] == platform
    assert not any(one.get("outside_asked") for one in detail["kinds_like"] if one["platform"] == platform)


def test_a_platform_the_person_did_not_say_is_never_added(run, meta):
    outcome = run("list_objects", {"scope": {"kind": "k8s_cluster"}}, sentence="show me all clusters")
    assert outcome.refusal.detail[RETRY_WITH] == {"scope": {"kind": "cluster"}}


def test_a_call_from_outside_a_chat_is_put_right_by_its_own_word(run, meta):
    outcome = run("list_objects", {"scope": {"kind": "k8s_cluster"}}, sentence=None)
    assert outcome.refusal.detail[RETRY_WITH] == {"scope": {"platform": "kubernetes", "kind": "cluster"}}


def test_the_put_right_call_keeps_every_other_word_of_the_call(run, meta, store, ctx, estate):
    estate.search("Box1", estate.row("k-1", "Box1", "kubernetes", "cluster"))
    run("search_objects", {"query": "Box1"}, sentence="show the kubernetes nodes of Box1")
    outcome = run("list_objects", {"scope": {"kind": "k8s_node", "container_ref": "o_1"}, "count_only": True},
                  sentence="show the kubernetes nodes of Box1")
    assert outcome.refusal.detail[RETRY_WITH] == {"scope": {"platform": "kubernetes", "kind": "node",
                                                            "container_ref": "o_1"}, "count_only": True}


def test_the_put_right_call_reads_only_the_platform_said(run, meta, estate):
    estate.items({"subsystem": "cluster", "hw_type": "kubernetes"},
                 estate.row("k-1", "k8s-prod", "kubernetes", "cluster"))
    refused = run("list_objects", {"scope": {"kind": "k8s_cluster"}}, sentence="show me all kubernetes clusters")
    outcome = run("list_objects", refused.refusal.detail[RETRY_WITH], sentence="show me all kubernetes clusters")
    assert outcome.answer.summary["by_platform"] == {"kubernetes": 1}
