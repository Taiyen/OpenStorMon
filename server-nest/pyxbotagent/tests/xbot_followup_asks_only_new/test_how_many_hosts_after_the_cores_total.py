"""A count asked after a turn that gave a set total and a count is said by the count, not the earlier total."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ESXI, SCOPE, compose, last, made, numbers, offered

CORES = "How many CPU cores are in VMware ESXi servers?"


def _cores_and_hosts(ask, refs: dict[str, str]) -> dict[str, Any]:
    """Turn 1 as the model called it: the cores metric read twice, the second with its sum, a value and a count."""

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["total"] = offered(request, "Total", "cpu_core")
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": refs["total"], "period": {"kind":
                                                                                                    "latest"}}))

    def summed(request: dict[str, Any]) -> dict[str, Any]:
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": refs["total"],
                                            "period": {"kind": "latest"}, "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        refs.update(read=made(request), held=made(request, "selection_ref"))
        return compose([{"kind": "value", "result_refs": [refs["read"]]},
                        {"kind": "count", "result_refs": [refs["read"]]}],
                       [{"form": "total", "about": [refs["held"]], "quantity": "CPU cores"},
                        {"form": "count", "about": [refs["held"]], "quantity": "VMware ESXi servers"}])

    first, _model = ask(CORES, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})), read, summed,
                                answer])
    assert numbers(first) == [480, 12]
    return first


def test_how_many_esxi_hosts_after_the_cores_total_is_said_by_the_count(ask):
    refs: dict[str, str] = {}
    _cores_and_hosts(ask, refs)
    second, _model = ask("How many ESXi hosts are there?", [
        compose([{"kind": "count", "result_refs": [refs["read"]]}], [{"form": "count", "about": [refs["held"]]}]),
    ])
    assert numbers(second) == [12]
    assert second["claims"][0]["kind"] == "count" and "12 VMware ESXi" in second["claims"][0]["text"]
    assert "480" not in json.dumps(second["claims"])


def test_the_cores_total_asked_again_over_the_same_read_is_said_again(ask):
    refs: dict[str, str] = {}
    _cores_and_hosts(ask, refs)
    second, _model = ask(CORES, [
        compose([{"kind": "value", "result_refs": [refs["read"]]}],
                [{"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}]),
    ])
    assert numbers(second)[0] == 480


def test_a_part_over_the_earlier_read_that_is_the_whole_answer_is_kept(ask):
    refs: dict[str, str] = {}
    _cores_and_hosts(ask, refs)
    # the ask restated in a form the only draft does not give; leaving the draft out would leave no answer
    second, _model = ask("What was that total again?", [
        compose([{"kind": "value", "result_refs": [refs["read"]]}], [{"form": "count", "about": [refs["held"]]}]),
    ])
    assert numbers(second) == [480]


def test_a_part_over_the_earlier_read_beside_a_failed_draft_is_kept(ask):
    refs: dict[str, str] = {}
    _cores_and_hosts(ask, refs)
    step = compose([{"kind": "count", "result_refs": ["r_999"]}, {"kind": "value", "result_refs": [refs["read"]]}],
                   [{"form": "count", "about": [refs["held"]]}])
    second, _model = ask("What was that total again?", [step, step])
    assert 480 in numbers(second)


def _memory_steps(refs: dict[str, str]) -> list[Any]:
    """The memory total of the held hosts read now, drafted beside the cores total asked again."""

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["memory"] = offered(request, "Memory total")
        return tool_calls(("read_properties", {"subject": {"selection_ref": refs["held"]},
                                               "property_refs": [refs["memory"]], "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        refs.setdefault("memory_read", made(request))
        return compose([{"kind": "value", "result_refs": [refs["memory_read"]], "measure_ref": refs["memory"]}],
                       [{"form": "total", "about": [refs["held"]], "quantity": "memory"},
                        {"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}])

    return [tool_calls(("capabilities", {"scope": ESXI, "query": "memory"})), read, answer, answer]


def test_the_cores_restated_at_the_time_they_were_read_are_not_asked_for_again(ask):
    refs: dict[str, str] = {}
    _cores_and_hosts(ask, refs)
    second, model = ask("and the memory right now?", _memory_steps(refs))
    assert len(model.requests) == 3
    assert len(numbers(second)) == 1 and "Memory total" in second["claims"][0]["text"]


def test_the_cores_restated_over_another_time_are_asked_for(ask):
    refs: dict[str, str] = {}
    _cores_and_hosts(ask, refs)
    second, model = ask("and the memory, and the cores over the last 24 hours?", _memory_steps(refs))
    assert len(model.requests) == 4
    assert "CPU cores" in last(model.requests[3])["error"]["detail"]["errors"][0]
