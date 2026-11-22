"""capabilities offers the property that counts what the words name, by NG's labels and keys."""

from __future__ import annotations

import pytest

from .conftest import ESXI, VM, VM_PROPERTIES, vms

CORES_QUESTION = "How many CPU cores are in VMware ESXi servers?"


def _offer(bench, args, sentence=CORES_QUESTION):
    outcome = bench.run("capabilities", args, sentence=sentence)
    assert outcome.ok, outcome.refusal
    return [one["label"] for one in outcome.answer.extras["measures"]], outcome.answer.notes


def test_the_cpu_word_of_the_cores_turn_offers_cores_and_threads(bench, estate):
    # the first call of the cores turn: 'cpu' over the kind's properties
    estate.esxi()
    labels, _notes = _offer(bench, {"scope": ESXI, "kind_of": "properties", "query": "cpu"})
    assert {"Cores", "Threads", "CPU total", "CPU used", "Processor"} <= set(labels)
    assert "Memory total" not in labels and "Uptime" not in labels


@pytest.mark.parametrize("query, first", [("cpu cores", "Cores"), ("cores", "Cores"), ("threads", "Threads"),
                                          ("cpu threads", "Threads"), ("memory size", None)])
def test_the_measure_whose_label_says_the_quantity_comes_first(bench, estate, query, first):
    estate.esxi()
    labels, _notes = _offer(bench, {"scope": ESXI, "query": query})
    if first is not None:
        assert labels[0] == first
    else:
        assert "Memory total" in labels and "Memory used" not in labels
    assert "CPU total" not in labels


@pytest.mark.parametrize("query, wanted, missing, said", [
    ("number of cores", "Cores", ["number", "of"], "'cores'"), ("core count", "Cores", ["count"], "'core'"),
    ("memory capacity", "Memory total", ["capacity"], "'memory'")])
def test_words_no_measure_has_are_said_and_those_with_all_the_others_are_offered(bench, estate, query, wanted,
                                                                                  missing, said):
    estate.esxi()
    answer = bench.run("capabilities", {"scope": ESXI, "query": query}, sentence=CORES_QUESTION).answer
    labels = [one["label"] for one in answer.extras["measures"]]
    assert wanted in labels and "Uptime" not in labels and "Processor" not in labels
    assert answer.summary["no_measure_has"] == missing and "usual_measure" not in answer.summary
    assert any(f"has every word of {query!r}: none has {', '.join(repr(one) for one in missing)}" in note
               and f"each one offered has {said}" in note for note in answer.notes)


def test_counterexample_a_word_no_measure_has_still_lists_the_whole_offer(bench, estate):
    estate.esxi()
    labels, notes = _offer(bench, {"scope": ESXI, "kind_of": "properties", "query": "xyzzy"})
    assert "Cores" in labels and "Uptime" in labels
    assert any("has the word(s) 'xyzzy'" in note for note in notes)


def test_the_vcpu_and_the_memory_of_vms_are_found_by_their_labels(bench, estate):
    estate.dictionary("vm", VM_PROPERTIES)
    estate.configuration("vCPU", "vCPU", None, {one["item_id"]: 4 for one in vms()}, kind="vm", hosts=vms())
    labels, _notes = _offer(bench, {"scope": VM, "kind_of": "properties", "query": "vcpu"},
                            sentence="How many vCPUs do the VMware VMs have?")
    assert labels == ["vCPU"]
    labels, _notes = _offer(bench, {"scope": VM, "kind_of": "properties", "query": "memory"},
                            sentence="How much memory do the VMware VMs have in total?")
    assert labels == ["Memory"]
