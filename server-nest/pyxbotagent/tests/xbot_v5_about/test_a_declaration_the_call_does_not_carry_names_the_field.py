"""An aggregate no declared part admits is refused with each field that does not match, beside what the call carries."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.catalog import load_catalog
from tests.xbot_aggregate.test_aggregate import AggregateWorld, args, chat

DECLARED = "This aggregate does not match the request declared before reading"


@pytest.fixture
def agent_catalog():
    return load_catalog(None)


def _refused(runtime, sentence: str, *calls: dict) -> list[str]:
    world = AggregateWorld()
    message, model = chat(runtime, world, sentence,
                          [tool_calls(("aggregate_objects", one)) for one in calls] + [tool_calls()])
    assert not any(path == "exporter/configuration" for _method, path, _body in world.requests)
    return [step["summary"] for step in message["trace"] if DECLARED in step["summary"]]


def test_a_count_declared_as_a_total_names_the_form(runtime):
    task = args("count")
    task["asked"][0]["form"] = "total"
    [said] = _refused(runtime, "How many VMware ESXi hosts?", task)
    assert f'{DECLARED}: form "total" is declared, and this count answers form "count".' in said, said
    assert "literal property predicate" not in said


def test_a_sum_of_another_quantity_names_the_quantity_it_sums(runtime):
    task = args(quantity="CPU cores")
    task["asked"][0]["quantity"] = "memory"
    [said] = _refused(runtime, "Total memory of the VMware ESXi hosts?", task)
    assert 'quantity "memory" is declared, and this sum is of "CPU cores"' in said, said
    assert 'form "' not in said and "literal property predicate" in said, said


def test_a_count_restated_as_other_words_names_the_kind_it_counts(runtime):
    task = args("count")
    task["asked"][0]["quantity"] = "VMware ESXi servers"
    [said] = _refused(runtime, "How many VMware ESXi hosts?", task)
    assert 'quantity "VMware ESXi servers" is declared, and this count is of kind "esxi"' in said, said


def test_the_tape_drive_turn_is_told_the_evidence_a_plain_grouped_count_reads(runtime):
    worded = {"operation": "count", "language": "en", "scope": {"kind": "drive", "class": "tape"},
              "group_by": {"key": "firmware_version"},
              "asked": [{"form": "count", "about": ["tape drives"], "quantity": "drive", "evidence": "property"}]}
    plain = {**worded, "asked": [{**worded["asked"][0], "about": []}]}
    first, second = _refused(runtime, "group the drives of the tape libraries by firmware version", worded, plain)
    assert 'evidence "property" is declared, and this call reads inventory' in first, first
    told = first.split(DECLARED)[1]
    assert "about" not in told and "quantity" not in told and "form" not in told, first


def test_a_state_no_condition_keeps_names_the_conditions_the_call_keeps(runtime):
    task = args("count", conditions=[{"key": "power_state", "op": "eq", "value": "poweredOff"}])
    task["asked"][0]["in_state"] = "running"
    [said] = _refused(runtime, "How many VMware ESXi hosts are running?", task)
    assert 'in_state "running" is declared, and its eq conditions keep ["poweredOff"]' in said, said


def test_two_fields_that_do_not_match_are_both_named(runtime):
    task = args("count")
    task["asked"][0].update(form="total", quantity="VMware ESXi servers")
    [said] = _refused(runtime, "How many VMware ESXi hosts?", task)
    assert 'form "total" is declared' in said and 'quantity "VMware ESXi servers" is declared' in said, said
