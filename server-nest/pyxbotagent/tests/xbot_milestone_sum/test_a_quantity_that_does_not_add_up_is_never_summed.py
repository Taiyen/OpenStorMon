"""A duration or a share is never added up over objects, offered as a sum or named for another total."""

from __future__ import annotations

import pytest

from .conftest import ESXI, SCOPE, esxi_hosts

QUESTION = "What is the total uptime of the VMware ESXi hosts?"


def test_the_uptime_in_days_is_refused_as_a_sum_through_the_public_schema(bench, estate):
    estate.esxi()
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": ["esxi_uptime_days"],
                                            "set_aggregate": "sum"}, sentence=QUESTION)
    assert outcome.refusal_code == "malformed_request"
    assert outcome.refusal.message == ("Uptime (Day) is not an amount that adds up over objects: its sum would mean "
                                       "nothing.")
    assert "avg, min or max" in outcome.to_json()["error"]["detail"]["next_step"]


@pytest.mark.parametrize("mode, number", [("avg", 30), ("max", 30)])
def test_counterexample_its_average_or_maximum_is_still_one_number(bench, estate, mode, number):
    estate.esxi()
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": ["esxi_uptime_days"],
                                            "set_aggregate": mode}, sentence=QUESTION)
    assert outcome.ok and outcome.answer.summary["set"]["value"] == number


def test_a_read_of_the_uptime_offers_no_sum_and_a_total_never_names_it_as_another_quantity(bench, estate):
    estate.esxi()
    bench.run("capabilities", {"scope": ESXI, "kind_of": "properties"}, sentence=QUESTION)
    uptime = bench.run("read_properties", {"subject": SCOPE, "properties": ["esxi_uptime_days"]}, sentence=QUESTION)
    assert uptime.ok and not {"set_total", "total_of", "other_properties"} & set(uptime.answer.summary)
    cores = bench.run("read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"], "set_aggregate": "sum"},
                      sentence=QUESTION)
    named = cores.answer.summary["other_properties"]
    assert "esxi_uptime_days" not in named and named["hw_numCpuThreads"] == "Threads"


def test_a_share_in_percent_is_not_added_up_either(bench, estate):
    estate.dictionary("esxi", [("cpu_ready_percent", "CPU ready", "percent")])
    estate.configuration("cpu_ready_percent", "CPU ready", "percent", {host["item_id"]: 5 for host in esxi_hosts()})
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": ["cpu_ready_percent"],
                                            "set_aggregate": "sum"}, sentence="What is the CPU ready of the hosts?")
    assert outcome.refusal_code == "malformed_request" and "(%)" in outcome.refusal.message
