"""XBOT-023 (D2): plain 'storage pools' are the pools of the class Storage (class storage, kind pool); a
server platform's own kind labelled 'Storage pool' is read only when that platform is named. A refusal in the class
never sends the model to the other class, and a call that went there by the label is put right. The same holds for
any class word with its own kind ('storage volumes'). Every name is a placeholder."""

from __future__ import annotations

import pytest

from pyxbotagent.core.errors import RETRY_WITH

POOLS = "Give me a list of all storage pools with capacity (total, used, free)"
VOLUMES = "list all storage volumes"


SAID = [(POOLS, "storage_pool", "pool"), (VOLUMES, "storage_volume", "volume")]


@pytest.mark.parametrize("sentence, kind, own", SAID)
def test_a_kind_the_class_does_not_record_is_put_right_to_the_class_kind_its_words_name(run, meta, sentence, kind,
                                                                                         own):
    outcome = run("list_objects", {"scope": {"class": "storage", "kind": kind}}, sentence=sentence)
    assert outcome.refusal_code == "unknown_scope_value"
    detail = outcome.refusal.detail
    assert detail[RETRY_WITH] == {"scope": {"class": "storage", "kind": own}}
    assert {one["platform"] for one in detail["kinds_like"]} == {"eseries", "netapp"}
    assert "outside the class asked" in outcome.refusal.message


@pytest.mark.parametrize("sentence, kind, own", SAID)
def test_the_other_platforms_kind_of_the_same_words_is_put_right_when_its_platform_was_not_named(run, meta, sentence,
                                                                                                 kind, own):
    outcome = run("list_objects", {"scope": {"kind": kind}}, sentence=sentence)
    assert outcome.refusal_code == "unknown_scope_value"
    detail = outcome.refusal.detail
    assert detail[RETRY_WITH] == {"scope": {"class": "storage", "kind": own}}
    outside = [one for one in detail["kinds_like"] if one.get("outside_asked")]
    assert [(one["platform"], one["kind"]) for one in outside] == [("nutanix", kind)]


@pytest.mark.parametrize("sentence, kind", [("Give me a list of Nutanix storage pools with capacity", "storage_pool"),
                                            ("list the nutanix storage volumes", "storage_volume")])
def test_the_platform_named_reads_its_own_kind(run, meta, estate, sentence, kind):
    estate.items({"subsystem": kind}, estate.row("n-1", "n-1", "nutanix", kind))
    outcome = run("list_objects", {"scope": {"kind": kind}}, sentence=sentence)
    assert outcome.answer.summary["by_platform"] == {"nutanix": 1}


def test_the_class_pools_are_read_one_row_each_and_never_a_server_pool(run, meta, estate):
    estate.items({"subsystem": "pool", "class": "storage"},
                 estate.row("p-1", "p-1", "eseries", "pool"), estate.row("p-2", "p-2", "netapp", "pool"))
    refused = run("list_objects", {"scope": {"kind": "storage_pool"}}, sentence=POOLS)
    outcome = run("list_objects", refused.refusal.detail[RETRY_WITH], sentence=POOLS)
    assert outcome.answer.summary["by_platform"] == {"eseries": 1, "netapp": 1}
    assert len(outcome.answer.rows) == 2


def test_the_platforms_door_says_the_class_reading_first(run, meta):
    outcome = run("platforms", {"query": "storage pool"}, sentence=POOLS)
    summary = outcome.answer.summary
    assert list(summary["matched_by"])[:2] == ["eseries", "netapp"]
    assert summary["scoped_kinds"] == [{"class": "storage", "kind": "pool", "platforms": ["eseries", "netapp"]}]
    assert any("meant only when the person names that platform" in note for note in outcome.answer.notes)


@pytest.mark.parametrize("tool", ["list_objects", "aggregate_objects"])
def test_a_bare_kind_cannot_count_other_classes_when_the_question_names_storage(run, meta, estate, tool):
    estate.items({"subsystem": "pool"}, estate.row("p-1", "p-1", "eseries", "pool"),
                 estate.row("x-1", "x-1", "xenserver", "pool"))
    args = {"scope": {"kind": "pool"}}
    if tool == "aggregate_objects":
        args.update(operation="count", language="en", asked=[{"form": "count", "about": []}])
    outcome = run(tool, args, sentence="How many storage pools are there?")
    assert outcome.refusal_code == "unknown_scope_value", outcome.to_json()
    assert outcome.refusal.detail[RETRY_WITH]["scope"] == {"class": "storage", "kind": "pool"}
    assert not estate.posted()


@pytest.mark.parametrize("sentence", [
    None, "How many pools are there?", "List storage volumes; how many pools are there across all classes?",
    "Count pools across all classes, including storage.", "Count all pools except storage pools.",
    "Show storage. How many pools are there in total?",
])
def test_class_correction_does_not_rewrite_mcp_or_compound_and_exclusion_scopes(run, meta, estate, sentence):
    estate.items({"subsystem": "pool"}, estate.row("p-1", "p-1", "eseries", "pool"),
                 estate.row("x-1", "x-1", "xenserver", "pool"))
    outcome = run("list_objects", {"scope": {"kind": "pool"}}, sentence=sentence)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["by_platform"] == {"eseries": 1, "xenserver": 1}
