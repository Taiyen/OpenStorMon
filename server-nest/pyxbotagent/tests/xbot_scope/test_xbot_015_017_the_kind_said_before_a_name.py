"""XBOT-015: 'VMs using datastore vol-x'. The kind the person wrote before a name says which of its wearers are meant:
datastores of that name are the candidates, a storage volume of the same name is not. When only objects of another
class wear the name, none of them is taken for it: they stay candidates to ask about, with a note. A word inside a
platform name ('server' in 'SQL Server') is no kind word, and a class word with its kind ('storage pool') is that
kind of that class, never another platform's kind labelled alike. XBOT-017 stays: several objects of the kind asked
wearing one name are asked between, and a loose word of the same class ('host' before a VM's name) still finds its
object. Every name is a placeholder."""

from __future__ import annotations

import pytest


def _search(run, estate, name: str, sentence: str, *rows):
    estate.search(name, *rows)
    return run("search_objects", {"query": name}, sentence=sentence).answer


@pytest.mark.parametrize("word, kind, platform, other", [
    ("datastore", "datastore", "vmware", ("netapp", "volume")),
    ("pool", "pool", "eseries", ("nutanix", "storage_pool")),
])
def test_only_the_wearers_of_the_kind_said_are_candidates(run, meta, estate, word, kind, platform, other):
    row = estate.row
    answer = _search(run, estate, "vol-x", f"Show me VMs using {word} vol-x.",
                     row("a", "vol-x", platform, kind, parent="p-a", parent_id="pa"),
                     row("b", "vol-x", platform, kind, parent="p-b", parent_id="pb"),
                     row("c", "vol-x", other[0], other[1], parent="p-c", parent_id="pc"))
    assert {one["kind"] for one in answer.extras["candidates"]} == {kind}
    assert [one["status"] for one in answer.extras["candidates"]] == ["candidate", "candidate"]
    assert answer.summary["kind_said"][0]["left_out"] == 1


@pytest.mark.parametrize("word, other", [("datastore", ("netapp", "volume")), ("database", ("commvault",
                                                                                            "postgresqlbackup"))])
def test_a_name_worn_only_by_another_class_is_asked_about_never_taken(run, meta, estate, word, other):
    answer = _search(run, estate, "vol-y", f"Show me VMs using {word} vol-y.",
                     estate.row("c", "vol-y", other[0], other[1]))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [(other[1], "candidate")]
    assert answer.empty is None
    [said] = answer.summary["kind_said"]
    assert (said["word"], said["left_out"], said["worn_by_other_kinds"]) == (word, 0, {f"{other[0]} {other[1]}": 1})
    assert any(note.startswith(f"The person wrote {word!r} right before 'vol-y', but no object of that kind wears it")
               for note in answer.notes)


def test_a_word_inside_a_platform_name_is_no_kind_word(run, meta, estate):
    # 'server' is a kind of IBM Power and the label of a class, but here it is part of 'SQL Server'
    answer = _search(run, estate, "prod01", "how busy is SQL Server prod01", estate.row("d", "prod01", "sqlserver", "db"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("db", "determined")]
    assert "kind_said" not in answer.summary


def test_a_loose_word_of_another_class_keeps_the_object_to_ask_about(run, meta, estate):
    answer = _search(run, estate, "pg-main", "show the load of the server pg-main",
                     estate.row("d", "pg-main", "postgres", "db"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("db", "candidate")]
    assert answer.empty is None
    assert answer.summary["kind_said"][0]["worn_by_other_kinds"] == {"postgres db": 1}


def test_a_class_word_with_its_kind_is_that_kind_of_that_class(run, meta, estate):
    row = estate.row
    # D2: 'storage pool' is a pool of the class Storage, not Nutanix's kind labelled 'Storage pool'
    answer = _search(run, estate, "vol-a", "how full is storage pool vol-a",
                     row("s", "vol-a", "eseries", "pool"), row("n", "vol-a", "nutanix", "storage_pool"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("pool", "determined")]
    assert answer.summary["kind_said"][0]["left_out_kinds"] == {"nutanix storage_pool": 1}


def test_another_platforms_kind_labelled_alike_is_only_asked_about(run, meta, estate):
    answer = _search(run, estate, "vol-a", "how full is storage pool vol-a",
                     estate.row("n", "vol-a", "nutanix", "storage_pool"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("storage_pool", "candidate")]
    assert answer.summary["kind_said"][0]["worn_by_other_kinds"] == {"nutanix storage_pool": 1}


def test_the_platform_named_brings_its_own_kind(run, meta, estate):
    row = estate.row
    answer = _search(run, estate, "vol-a", "how full is Nutanix storage pool vol-a",
                     row("s", "vol-a", "eseries", "pool"), row("n", "vol-a", "nutanix", "storage_pool"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("storage_pool", "determined")]


def test_a_loose_word_of_the_same_class_still_finds_its_object(run, meta, estate):
    answer = _search(run, estate, "app01", "how busy is the host app01", estate.row("v", "app01", "vmware", "vm"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("vm", "determined")]


def test_three_esxi_hosts_of_one_name_are_asked_between(run, meta, estate):
    row = estate.row
    answer = _search(run, estate, "esxi-01", "How many VMs are running on ESXi server esxi-01?",
                     row("h1", "esxi-01", "vmware", "esxi", parent="vc-1", parent_id="p1"),
                     row("h2", "esxi-01", "vmware", "esxi", parent="vc-2", parent_id="p2"),
                     row("h3", "esxi-01", "vmware", "esxi", parent="vc-3", parent_id="p3"))
    assert [one["status"] for one in answer.extras["candidates"]] == ["candidate"] * 3
    assert answer.extras["same_name_groups"][0]["refs"] == ["o_1", "o_2", "o_3"]
