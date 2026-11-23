"""New phrasings in English and Czech: how often the word finds NG's property, and no total of another quantity."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import coverage_gaps

from .conftest import ESXI, VM, VM_PROPERTIES, vms

GIB = 1024 ** 3
#: sentence, grain, the word the model sends to capabilities, the quantity it restates, NG's label, a wrong read
PHRASINGS = [
    ("How many CPU cores do my ESXi hosts have altogether?", ESXI, "cpu cores", "CPU cores", "Cores", "host_ghz"),
    ("What is the total number of physical cores across all VMware ESXi servers?", ESXI, "physical cores",
     "physical cores", "Cores", "host_ghz"),
    ("Sum of CPU threads on the ESXi hosts", ESXI, "cpu threads", "CPU threads", "Threads", "hw_numCpuCores"),
    ("How many logical processors do the ESXi hosts have in total?", ESXI, "logical processors",
     "logical processors", "Threads", "hw_numCpuCores"),
    ("How much RAM is installed in all ESXi hosts?", ESXI, "ram", "RAM", "Memory total", "host_ghz"),
    ("Total memory of the ESXi servers in TiB?", ESXI, "memory", "memory", "Memory total", "host_ghz"),
    ("How many GiB of memory do the ESXi hosts have?", ESXI, "memory size", "memory size", "Memory total",
     "overallMemoryUsage_gb"),
    ("How many vCPUs are assigned to VMware VMs in total?", VM, "vcpu", "vCPUs", "vCPU", "Reserved_MHz"),
    ("How much memory is configured on all VMware VMs?", VM, "memory", "memory", "Memory", "Reserved_MHz"),
    ("Kolik jader mají ESXi?", ESXI, "cores", "cores", "Cores", "host_ghz"),
    ("Kolik vláken mají všechny ESXi hosty dohromady?", ESXI, "threads", "threads", "Threads", "hw_numCpuCores"),
    ("Kolik paměti mají ESXi servery celkem?", ESXI, "memory", "memory", "Memory total", "hw_numCpuCores"),
    ("Kolik vCPU mají VMware VM celkem?", VM, "vcpu", "vCPU", "vCPU", "Memory_size"),
    ("Jaký je celkový počet procesorových jader na ESXi?", ESXI, "cpu cores", "CPU cores", "Cores", "host_ghz"),
]
#: More measures offered than this is the whole offer, not the word finding one.
FOUND_WITHIN = 10


def _vm_estate(estate) -> None:
    estate.dictionary("vm", VM_PROPERTIES)
    for key, label, unit, each in (("vCPU", "vCPU", None, 4), ("Memory_size", "Memory", "bytes", 16 * GIB),
                                   ("Reserved_MHz", "Reserved", "hertz", 1_000_000_000)):
        estate.configuration(key, label, unit, {one["item_id"]: each for one in vms()}, kind="vm", hosts=vms())


def _finds(bench, sentence: str, grain: dict[str, str], query: str, label: str) -> bool:
    offer = bench.run("capabilities", {"scope": grain, "kind_of": "properties", "query": query}, sentence=sentence)
    measures = offer.answer.extras["measures"]
    return any(one["label"] == label for one in measures) and len(measures) < FOUND_WITHIN


def _check(bench, sentence: str, grain: dict[str, str], key: str, quantity: str) -> tuple[Any, list[Any]]:
    read = bench.run("read_properties", {"subject": {"scope": grain}, "properties": [key], "set_aggregate": "sum"},
                     sentence=sentence)
    assert read.ok, read.refusal
    composed, env, message = bench.compose({"kind": "value", "result_refs": [read.answer.refs_out.result_ref]},
                                           asked=[{"form": "total", "about": [], "quantity": quantity}])
    return message, coverage_gaps(composed, env)


@pytest.mark.parametrize("sentence, grain, query, quantity, label, wrong", PHRASINGS)
def test_a_phrasing_finds_ngs_property_and_its_total_passes_only_for_its_quantity(bench, estate, sentence, grain,
                                                                                   query, quantity, label, wrong):
    estate.esxi()
    _vm_estate(estate)
    found = _finds(bench, sentence, grain, query, label)
    key = {one[1]: one[0] for one in [("hw_numCpuCores", "Cores"), ("hw_numCpuThreads", "Threads"),
                                      ("host_memorySize_gb", "Memory total"), ("vCPU", "vCPU"),
                                      ("Memory_size", "Memory")]}[label]
    message, gaps = _check(bench, sentence, grain, key, quantity)
    if found:
        # the right total of a quantity its word finds is never sent back
        assert gaps == [] and message["claims"][0]["verification"]["passed"]
    wrong_message, wrong_gaps = _check(bench, sentence, grain, wrong, quantity)
    distinct = any(word.casefold() in label.casefold() for word in quantity.split())
    if distinct:
        # where NG's label says the quantity, a total of another property is no answer to it
        assert wrong_gaps, wrong_message["claims"][0]["text"]


def test_the_share_of_phrasings_whose_word_finds_the_property(bench, estate):
    estate.esxi()
    _vm_estate(estate)
    missed = [sentence for sentence, grain, query, _quantity, label, _wrong in PHRASINGS
              if not _finds(bench, sentence, grain, query, label)]
    found = len(PHRASINGS) - len(missed)
    print(f"exploratory: the word found NG's property in {found} of {len(PHRASINGS)} phrasings "
          f"({100 * found // len(PHRASINGS)} %); not found: {missed}")
    assert found >= 12
