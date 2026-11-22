"""A threshold list names the statistic read, keeps values apart from the threshold and offers only what was open."""

from __future__ import annotations

import pytest

from .conftest import (LAST_DAY, NUTANIX_VM, cells_of, column_of, in_czech, notes_of, only, table_of)

QUESTION = "Give me a list of Nutanix VMs with average CPU% above 25% over the last 24 hours."
VAGUE = "Give me a list of Nutanix VMs with average CPU above 25% over the last 24 hours."
#: The 10 of the lab's 30 Nutanix VMs above 25 %, in the order NG returned them.
PASSED = {("b3f6f7c7-4004-4abc-90ab-000000010004", "vm-oracle-prod-01"): 28.21697705464911,
          ("b3f6f7c7-4007-4abc-90ab-000000010007", "vm-app-web-002"): 29.038279828792657,
          ("b3f6f7c7-400c-4abc-90ab-00000001000c", "vm-vdi-pool-001"): 26.88372904980224,
          ("b3f6f7c7-400f-4abc-90ab-00000001000f", "vm-vdi-pool-004"): 26.358138845357317,
          ("b3f6f7c7-4011-4abc-90ab-000000010011", "vm-vdi-pool-006"): 25.815385193442616,
          ("b3f6f7c7-4015-4abc-90ab-000000010015", "vm-monitoring-graf"): 28.19632916367427,
          ("b3f6f7c7-4016-4abc-90ab-000000010016", "vm-ad-dc-01"): 25.61654737851345,
          ("b3f6f7c7-4018-4abc-90ab-000000010018", "vm-ci-jenkins-001"): 29.09394768106814,
          ("b3f6f7c7-4019-4abc-90ab-000000010019", "vm-ci-runner-001"): 27.236287011668242,
          ("b3f6f7c7-401b-4abc-90ab-00000001001b", "vm-fileserver-01"): 27.343520298735193}
CONDITION = "average CPU % above 25 %"
TITLE = f"10 Nutanix VMs on NTNX-57A7B317-NUTANIX-1 with {CONDITION} in the last 24 hours, ending now, of 30 checked"
OTHERS = "CPU (CPU core), CPU (Peak) (CPU core), CPU (Peak) (%) and CPU Virtual (CPU core)"


def _args(measure: str, flt: dict | None, values: str = "avg") -> dict:
    return {"subject": {"scope": NUTANIX_VM}, "measure_ref": measure, "period": LAST_DAY, "values": values,
            **({"filter": flt} if flt else {})}


def _listed(bench, values: dict, *, sentence: str | None = QUESTION, threshold: float = 25, op: str = "gt",
            statistic: str = "avg", offered_under: str | None = "cpu") -> dict:
    """CPU offered for 'cpu', its average read above the threshold, one count drafted."""
    measure = bench.cpu(offered_under=offered_under, phrase="cpu" if offered_under else None)
    bench.aggregate(values, op=op, threshold=threshold, statistic=statistic, checked=30)
    read = bench.run("read_metrics", _args(measure, {"op": op, "value": threshold}, statistic), sentence=sentence)
    return bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                         asked=[{"form": "which", "about": [read.refs_out.selection_ref]}], sentence=sentence)


def test_the_nutanix_list_says_what_was_asked_and_nothing_unasked(bench):
    message = _listed(bench, PASSED)

    claim = only(message)
    assert claim["verification"]["passed"] and claim["count"] == 10
    table = table_of(message)
    assert table["title"] == TITLE
    value = column_of(table, "value")
    assert value["label"] == "Average CPU %, the last 24 hours, ending now"
    # 25.62 is never drawn as 26 beside "above 25"
    assert value["precision"] == 1
    assert round(PASSED[("b3f6f7c7-4016-4abc-90ab-000000010016", "vm-ad-dc-01")], value["precision"]) == 25.6
    assert cells_of(table, "value")[0] == pytest.approx(29.09394768106814)
    # the person named CPU %: the other CPU measures are not offered
    assert notes_of(message) == []


def test_a_vague_cpu_still_says_which_cpu_was_shown_and_offers_the_others_once(bench):
    message = _listed(bench, PASSED, sentence=VAGUE)
    assert notes_of(message) == [f"Shown: CPU %. XorMon also records {OTHERS}; ask for one of them by name."]


def test_counterexample_a_turn_without_words_keeps_the_note(bench):
    message = _listed(bench, PASSED, sentence=None)
    [note] = notes_of(message)
    assert note.startswith("Shown: CPU %. XorMon also records CPU (CPU core)")


def test_a_percent_measure_says_its_unit_once(bench):
    message = _listed(bench, PASSED, sentence=VAGUE)
    [note] = notes_of(message)
    assert "CPU % (%)" not in note and note.count("%") == note.count("CPU %") + 1  # 'CPU %' and 'CPU (Peak) (%)'


def test_a_value_a_hundredth_above_the_threshold_shows_two_decimals(bench):
    message = _listed(bench, {("vm-1", "vm-1"): 25.04, ("vm-2", "vm-2"): 31.5}, offered_under=None)
    assert column_of(table_of(message), "value")["precision"] == 2


def test_counterexample_values_well_apart_from_the_threshold_keep_ngs_precision(bench):
    message = _listed(bench, {("vm-1", "vm-1"): 41.4, ("vm-2", "vm-2"): 57.8}, offered_under=None)
    assert column_of(table_of(message), "value")["precision"] == 0


def test_a_value_below_a_threshold_is_kept_apart_from_it_as_well(bench):
    message = _listed(bench, {("vm-idle", "vm-idle"): 4.7, ("vm-off", "vm-off"): 0.4}, op="lt", threshold=5,
                      offered_under=None, sentence="Which Nutanix VMs had an average CPU% below 5% over the last 24 "
                                                   "hours?")
    assert column_of(table_of(message), "value")["precision"] == 1


def test_counterexample_a_list_without_a_threshold_keeps_ngs_precision_and_heads_by_its_statistic(bench):
    measure = bench.cpu()
    bench.aggregate(PASSED, checked=10)
    read = bench.run("read_metrics", _args(measure, None),
                     sentence="Show the average CPU of the Nutanix VMs over the last 24 hours.")
    table = table_of(bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]}))
    value = column_of(table, "value")
    assert value["precision"] == 0 and value["label"] == "Average CPU %, the last 24 hours, ending now"


def test_a_peak_read_is_headed_as_the_maximum(bench):
    message = _listed(bench, PASSED, statistic="max", offered_under=None,
                      sentence="Which Nutanix VMs had a peak CPU% above 25% over the last 24 hours?")
    assert column_of(table_of(message), "value")["label"] == "Maximum CPU %, the last 24 hours, ending now"


def test_the_condition_and_the_title_are_said_in_czech_and_the_column_keeps_its_digits(bench):
    message = _listed(bench, PASSED)
    czech_title = ("10 Nutanix VM na NTNX-57A7B317-NUTANIX-1 s průměrným CPU % nad 25 % za posledních 24 hodin, "
                   "končících nyní, z 30 zkontrolovaných")
    said = in_czech(message, {TITLE: czech_title})
    assert said.ok, said.note
    table = table_of(said.message)
    assert table["title"] == czech_title and column_of(table, "value")["precision"] == 1
    assert notes_of(said.message) == []


def test_counterexample_a_vague_cpu_with_none_above_still_offers_the_others(bench):
    message = _listed(bench, {}, sentence=VAGUE)
    assert only(message)["kind"] == "none_passed"
    [note] = notes_of(message)
    assert note.startswith("Shown: CPU %") and "XorMon also records CPU (CPU core)" in note
