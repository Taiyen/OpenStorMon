"""A word of the question covers an NG key whose words run together in camelCase, by the same rule as a label."""

from __future__ import annotations

import pytest

from pyxbotagent.core.words import key_word_groups, measure_covers, names_measure


@pytest.mark.parametrize("key, label, words", [
    ("hw_numCpuCores", "Cores", ["cpu"]), ("hw_numCpuCores", "Cores", ["cpu", "cores"]),
    ("hw_numCpuThreads", "Threads", ["cpu", "threads"]), ("hw_cpuModel", "Processor", ["cpu"]),
    ("host_memorySize_gb", "Memory total", ["memory", "size"]), ("overallCpuUsage_ghz", "CPU used", ["cpu", "usage"])])
def test_a_word_run_together_in_the_key_covers_the_measure(key, label, words):
    assert names_measure(key, label, None, words)


@pytest.mark.parametrize("key, label, words", [
    ("hw_numCpuCores", "Cores", ["cp"]), ("hw_numCpuCores", "Cores", ["memory"]),
    ("vcente_name", "vCenter", ["center"]), ("hw_numCpuCores", "Cores", ["cpu", "threads"]),
    ("host_ghz", "CPU total", ["cpu", "cores"])])
def test_counterexample_half_a_word_or_a_word_the_measure_lacks_covers_nothing(key, label, words):
    assert not names_measure(key, label, None, words)


def test_the_words_of_a_key_start_at_a_capital_after_a_small_letter_or_a_digit():
    assert key_word_groups("hw_numCpuCores") == [("hw",), ("num",), ("cpu",), ("cores",)]
    assert key_word_groups("disk2Read") == [("disk2",), ("read",)]
    # capitals in a row stay one word, as NG writes an abbreviation
    assert key_word_groups("vCPU") == [("v",), ("cpu",)] and key_word_groups("Provisioned_Space_GB") == [
        ("provisioned",), ("space",), ("gb",)]


def test_a_measure_says_the_asked_words_it_has_and_only_those():
    assert measure_covers("host_ghz", "CPU total", "GHz", ["cpu", "cores"]) == {"cpu"}
    assert measure_covers("hw_numCpuCores", "Cores", None, ["cpu", "cores"]) == {"cpu", "cores"}
    assert measure_covers("cpu_total_cores", "Total", "CPU core", ["cpu", "threads"]) == {"cpu"}
    assert measure_covers(None, None, None, ["cpu"]) == frozenset()
