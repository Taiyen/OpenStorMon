"""A word of the sentence names NG's word whole or in the person's plural, never NG's word cut short."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity

CZECH_CPU = "Jaká je vytížení CPU na esxi-04.dr.lab.local za poslední hodinu?"
CZECH_QUESTIONS = [CZECH_CPU, "Kolik mám OS Agent serverů?", "Ukaž všechny Kubernetes clustery"]
SHORT_KINDS = {"nas", "oss", "ha", "hamember", "qos"}


@pytest.mark.parametrize("said, written", [("na", "NAS"), ("os", "OSS"), ("gpu proces", "GPU Process"),
                                           ("storage clas", "Storage Class"), ("wait clas", "Wait Class"),
                                           ("job", "Jobs")])
def test_ngs_word_cut_short_is_not_spelled_alike(said, written):
    assert not identity.spelled_alike(said, written)


@pytest.mark.parametrize("said, written", [("nas", "NAS"), ("NASes", "NAS"), ("vms", "VM"), ("jobs", "Job"),
                                           ("jobs", "Jobs"), ("hyper-v", "hyperv"),
                                           ("volume folder", "volume_folder"), ("i/o station", "I/O Stations")])
def test_counterexample_whole_words_and_the_persons_plural_are_spelled_alike(said, written):
    assert identity.spelled_alike(said, written)


@pytest.mark.parametrize("one, other", [("session", "Sessions"), ("Aggregates", "Aggregate"), ("os agent",
                                                                                                "os agents")])
def test_counterexample_words_ng_writes_in_the_plural_are_alike_in_number_either_way(one, other):
    assert identity.alike_in_number(one, other) and identity.alike_in_number(other, one)


@pytest.mark.parametrize("phrase", ["na", "os", "gpu proces", "storage clas", "wait clas", "qo"])
def test_no_kind_is_found_by_its_word_cut_short(meta, phrase):
    assert meta.kinds_spelled(phrase, identity._held_platforms(meta)) == []


def test_counterexample_kinds_are_found_whole_and_in_the_persons_plural(meta):
    held = identity._held_platforms(meta)
    assert {(platform, kind) for platform, kind, _label in meta.kinds_spelled("nases", held)} == \
        {("unity", "nas"), ("storeonce", "nas")}
    assert {kind for _platform, kind, _label in meta.kinds_spelled("jobs", held)} == {"job", "jobs"}
    assert {kind for _platform, kind, _label in meta.kinds_spelled("storage classes", held)} == {"storageclass"}


def test_the_singular_of_a_plural_ng_word_reads_only_ngs_singular_kind(meta):
    # 'job' is NG's word Job; Veeam's Jobs is reached by 'jobs'
    found = meta.kinds_spelled("job", identity._held_platforms(meta))
    assert {kind for _platform, kind, _label in found} == {"job"}


@pytest.mark.parametrize("text, word", [
    (CZECH_CPU, "na"),
    ("Jaká je kapacita na box01?", "na"),
    ("what runs on os esxi-01", "os"),
    ("Show the storage clas usage", "storage clas"),
    ("Which wait clas is the slowest?", "wait clas")])
def test_the_sentence_wide_reading_never_reads_a_word_as_ngs_word_cut_short(read, asked, text, word):
    assert word not in read(text)
    assert word not in asked(text)
    assert not {"nas", "oss", "storageclass", "waitclass"} & set().union(*read(text).values(), *asked(text).values())


def test_the_czech_cpu_question_reads_only_cpu_and_esxi(read, asked):
    assert read(CZECH_CPU) == {"cpu": set(), "esxi": {"esxi"}}
    assert asked(CZECH_CPU) == {"esxi": {"esxi"}}


@pytest.mark.parametrize("text", CZECH_QUESTIONS)
def test_no_czech_question_reads_a_short_kind(read, asked, text):
    assert not SHORT_KINDS & set().union(*read(text).values(), *asked(text).values())


@pytest.mark.parametrize("text", ["Which cluster has the most VMs?", "Is there anything as big as box01?",
                                  "What is on the NAS box01 as of today?"])
def test_english_has_is_and_as_are_never_asked_as_kinds(asked, text):
    assert not {"has", "is", "as"} & set(asked(text))


@pytest.mark.parametrize("text, word, kinds", [
    ("compare the NASes", "nases", {"nas"}),
    ("how full is the NAS box01", "nas", {"nas"}),
    ("how many HAs are there", "has", {"ha", "hamember"}),
    ("how many VMs are there", "vms", {"vm"}),
    ("how many jobs failed", "jobs", {"job", "jobs"}),
    ("list the storage classes", "storage classes", {"storageclass"})])
def test_counterexample_whole_words_and_the_persons_plurals_still_read_as_kinds(read, asked, text, word, kinds):
    assert read(text)[word] >= kinds
    assert asked(text)[word] >= kinds


def test_a_czech_preposition_asks_no_kind_a_refusal_could_be_put_right_to(meta, sentence):
    ask = identity.AskedScope(sentence("Kolik je VM na clusteru?")).ask
    assert "nas" not in ask.kinds()
    assert "vm" in ask.kinds()


def test_a_class_word_with_a_kind_cut_short_is_no_scoped_kind(meta, sentence):
    assert identity.scoped_kinds(sentence("storage na"), meta, "storage na") == []


def test_counterexample_a_class_word_with_a_whole_kind_is_a_scoped_kind(meta, sentence):
    found = identity.scoped_kinds(sentence("storage nas"), meta, "storage nas")
    assert {(one.class_, one.kind) for one in found} == {("storage", "nas")}


def test_a_czech_preposition_before_the_looked_up_words_never_adds_ngs_kind_to_the_set(names_starting, made):
    # the objects whose names start with SIM: two VMs and a NAS of the same start
    answer = names_starting("Kolik VM začíná na SIM?", "SIM", made.row("v1", "SIM-vm01", "vmware", "vm"),
                            made.row("v2", "SIM-vm02", "vmware", "vm"), made.row("n1", "SIM-nas01", "unity", "nas"))
    assert answer.summary["count"] == 2 and answer.summary["by_kind"] == {"vm": 2}
    assert [one["word"] for one in answer.summary["read_as"]] == ["vm"]


def test_counterexample_the_whole_kind_before_the_looked_up_words_still_narrows_the_set(names_starting, made):
    answer = names_starting("Kolik NAS začíná na SIM?", "SIM", made.row("v1", "SIM-vm01", "vmware", "vm"),
                            made.row("n1", "SIM-nas01", "unity", "nas"))
    assert answer.summary["count"] == 1 and answer.summary["by_kind"] == {"nas": 1}
    assert "nas" in [one["word"] for one in answer.summary["read_as"]]


def test_a_czech_count_of_names_counts_only_the_kind_the_person_named(turn, world, made, meta):
    world.registry.tool("search_objects")(identity.search_objects)
    made.names_starting("SIM", made.row("v1", "SIM-vm01", "vmware", "vm"), made.row("v2", "SIM-vm02", "vmware", "vm"),
                        made.row("n1", "SIM-nas01", "unity", "nas"))
    count = {"claims": [{"kind": "count", "result_refs": ["r_1"]}]}
    message, _model = turn("Kolik VM začíná na SIM?", [tool_calls(("search_objects", {"query": "SIM",
                                                                                     "name_op": "prefix"})),
                                                      tool_calls(("compose_answer", count)),
                                                      tool_calls(("compose_answer", count))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2, claim["text"]
