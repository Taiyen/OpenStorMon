"""XBOT-025: 'top 5 databases on Pstgresql by size'. The person's word, even with a slip the model mended, names the
technology: objects that merely wear its name (backup jobs called PostgreSQL) are never taken for it, and a wrong key
of the technology or of its kind is put right to NG's own. Every name is a placeholder."""

from __future__ import annotations

import pytest

from pyxbotagent.core.errors import RETRY_WITH


@pytest.mark.parametrize("sentence, query, platform, wearer", [
    ("show me top 5 databases on Pstgresql by size", "PostgreSQL", "postgres",
     ("j-1", "PostgreSQL", "commvault", "postgresqlbackup")),
    ("list the Kuberentes clusters", "Kubernetes", "kubernetes", ("vm-9", "Kubernetes", "vmware", "vm")),
])
def test_a_mended_word_of_the_person_is_read_as_the_technology_before_any_object_wearing_it(run, meta, estate, sentence,
                                                                                           query, platform, wearer):
    item_id, name, own, kind = wearer
    estate.search(query, estate.row(item_id, name, own, kind), estate.row(item_id + "b", name, own, kind))
    outcome = run("search_objects", {"query": query}, sentence=sentence)
    answer = outcome.answer
    assert answer.extras["candidates"] == [] and answer.summary["candidates_found"] == 0
    assert [one["platforms"] for one in answer.summary["read_as"]] == [[platform]]
    assert any("not candidates for this sentence" in note for note in answer.notes)


def test_a_word_said_as_written_is_read_the_same(run, meta, estate):
    estate.search("PostgreSQL", estate.row("j-1", "PostgreSQL", "commvault", "postgresqlbackup"))
    outcome = run("search_objects", {"query": "PostgreSQL"}, sentence="show me top 5 databases on PostgreSQL by size")
    assert outcome.answer.extras["candidates"] == []


def test_a_name_the_person_wrote_whole_is_still_a_name(run, meta, estate):
    estate.search("pg-main", estate.row("d-1", "pg-main", "postgres", "db"))
    outcome = run("search_objects", {"query": "pg-main"}, sentence="how big is pg-main on Pstgresql")
    assert [one["ref"] for one in outcome.answer.extras["candidates"]] == ["o_1"]


def test_the_technology_key_and_its_kind_are_put_right_to_ngs_own(run, meta):
    sentence = "show me top 5 databases on Pstgresql by size"
    platform = run("list_objects", {"scope": {"platform": "postgresql", "kind": "database"}}, sentence=sentence)
    assert platform.refusal.detail[RETRY_WITH] == {"scope": {"platform": "postgres", "kind": "database"}}
    kind = run("list_objects", platform.refusal.detail[RETRY_WITH], sentence=sentence)
    assert kind.refusal.detail[RETRY_WITH] == {"scope": {"platform": "postgres", "kind": "db"}}


def test_a_kind_word_of_another_class_before_a_name_keeps_its_wearer_only_to_ask_about(run, meta, estate):
    # 'database pg-backup' where only a backup job wears the name: no database is named so, the job is only asked about
    estate.search("pg-backup", estate.row("j-2", "pg-backup", "commvault", "postgresqlbackup"))
    outcome = run("search_objects", {"query": "pg-backup"}, sentence="how big is the database pg-backup")
    answer = outcome.answer
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("postgresqlbackup", "candidate")]
    assert answer.summary["kind_said"][0]["worn_by_other_kinds"] == {"commvault postgresqlbackup": 1}
