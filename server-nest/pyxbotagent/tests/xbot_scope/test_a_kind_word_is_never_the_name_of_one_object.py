"""A word of the sentence that is the listed kind's own word, NG's key or label in either number ('PostgreSQL
backups' of the kind labelled PostgreSQL backup), is the kind, not the name of an object that happens to wear it:
the listed object stays a row of the listing (backup-tape-hw-0092, the NetBackup object called 'jobs'). A name of
another word that the sentence says is still asked apart when several objects wear it."""

from __future__ import annotations

KIND = {"subsystem": "postgresqlbackup", "hw_type": "commvault"}
SCOPE = {"kind": "postgresqlbackup", "platform": "commvault"}


def test_the_kinds_own_word_in_the_sentence_never_makes_the_listed_object_a_candidate(meta, estate, run):
    estate.items(KIND, estate.row("cv-1", "PostgreSQL backups", "commvault", "postgresqlbackup"))
    listed = run("list_objects", {"scope": SCOPE}, sentence="which PostgreSQL backups failed last night?")
    assert listed.ok, listed.to_json()
    assert not any(payload for method, path, payload in estate.ng.requests if path == "architecture/search")
    row = listed.answer.rows[0]
    assert row["name"] == "PostgreSQL backups"
    assert "stays a candidate" not in " ".join(listed.answer.notes)


def test_counterexample_a_name_the_sentence_says_that_several_objects_wear_is_still_asked_apart(meta, estate, run):
    estate.items(KIND, estate.row("cv-1", "pgprod", "commvault", "postgresqlbackup"))
    estate.search("pgprod", estate.row("cv-1", "pgprod", "commvault", "postgresqlbackup"),
                  estate.row("db-9", "pgprod", "postgres", "db"))
    listed = run("list_objects", {"scope": SCOPE}, sentence="did the pgprod backup fail last night?")
    assert listed.ok, listed.to_json()
    assert any("stays a candidate" in note for note in listed.answer.notes), listed.answer.notes


def test_counterexample_two_objects_of_the_kind_wearing_its_word_are_still_asked_apart(meta, estate, run):
    # two masters each keep an object of the kind named by the kind's word: which one is meant is still asked
    rows = [estate.row(one, "PostgreSQL backups", "commvault", "postgresqlbackup") for one in ("cv-1", "cv-2")]
    estate.items(KIND, *rows)
    estate.search("PostgreSQL backups", *rows)
    listed = run("list_objects", {"scope": SCOPE}, sentence="which PostgreSQL backups failed last night?")
    assert listed.ok, listed.to_json()
    assert any("stays a candidate" in note for note in listed.answer.notes), listed.answer.notes
